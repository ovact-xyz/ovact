// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {OvactPayoffMath} from "./OvactPayoffMath.sol";

/// @notice The part of a Chainlink AggregatorV3 proxy this book reads.
interface IOvactFeed {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
    function getRoundData(uint80 roundId) external view returns (uint80, int256, uint256, uint256, uint80);
}

/// @title OvactPaperBook
/// @notice A public notebook of FORWARD-TEST commitments for paper Protective Put runs on Robinhood Chain.
///
///         A run is committed before anything is known about its outcome: the book itself reads the entry price from a
///         Chainlink feed fixed at deployment, and records the strike, the modelled premium (as basis points of entry, with the
///         model inputs that produced it), the tenor and a virtual capital. After expiry anyone may settle it with the feed round
///         that was current at the expiry moment; the book checks that round against its neighbour, so the settlement price
///         cannot be chosen. Results (held alone vs held with the put) are written once and counted in the author's and the
///         notebook's running totals, so a track record cannot be trimmed afterwards: runs cannot be cancelled or edited.
///
///         Paper only. No funds, no tokens, nothing payable, no owner or admin, no upgrade. The feed list and its staleness limits
///         are fixed in the constructor. Notebooks are namespaces: the owner decides who else may commit into them.
contract OvactPaperBook {
    using OvactPayoffMath for uint256;

    // ---------------------------------------------------------------- limits

    uint256 public constant MIN_TENOR_DAYS = 1;
    uint256 public constant MAX_TENOR_DAYS = 365;
    /// @notice Strike between 50% and 120% of the entry price.
    uint256 public constant MIN_STRIKE_BPS = 5_000;
    uint256 public constant MAX_STRIKE_BPS = 12_000;
    /// @notice Model inputs recorded with every run (volatility up to 500% a year, rate up to 50% a year).
    uint256 public constant MAX_SIGMA_BPS = 50_000;
    uint256 public constant MAX_RATE_BPS = 5_000;
    /// @notice Virtual capital in feed units (8 decimals: $1 to $1,000,000,000).
    uint256 public constant MIN_CAPITAL = 1e8;
    uint256 public constant MAX_CAPITAL = 1e17;
    uint256 public constant MAX_FEEDS = 32;
    uint256 public constant MAX_BATCH = 40;
    /// @notice Model version the site uses to compute premiums (Black-Scholes, European put, no dividends).
    uint8 public constant MODEL_VERSION = 1;

    // ---------------------------------------------------------------- reason bits (checkCommit / checkSettle)

    uint256 public constant C_FEED_NOT_LISTED = 1 << 0;
    uint256 public constant C_TENOR = 1 << 1;
    uint256 public constant C_STRIKE = 1 << 2;
    uint256 public constant C_PREMIUM = 1 << 3;
    uint256 public constant C_PREMIUM_BELOW_INTRINSIC = 1 << 4;
    uint256 public constant C_CAPITAL = 1 << 5;
    uint256 public constant C_SIGMA = 1 << 6;
    uint256 public constant C_RATE = 1 << 7;
    uint256 public constant C_NOTEBOOK_MISSING = 1 << 8;
    uint256 public constant C_NOT_WRITER = 1 << 9;
    uint256 public constant C_PRICE_UNREADABLE = 1 << 10;
    uint256 public constant C_PRICE_STALE = 1 << 11;

    uint256 public constant S_NO_RUN = 1 << 0;
    uint256 public constant S_ALREADY_SETTLED = 1 << 1;
    uint256 public constant S_NOT_EXPIRED = 1 << 2;
    uint256 public constant S_ROUND_UNREADABLE = 1 << 3;
    uint256 public constant S_ROUND_AFTER_EXPIRY = 1 << 4;
    uint256 public constant S_ROUND_BEFORE_ENTRY = 1 << 5;
    uint256 public constant S_NEXT_ROUND_NOT_AFTER_EXPIRY = 1 << 6;
    uint256 public constant S_NOT_LAST_ROUND_AT_EXPIRY = 1 << 7;

    // ---------------------------------------------------------------- state

    enum Status {
        None,
        Open,
        Settled
    }

    struct Commit {
        address feed;
        uint32 notebook; // 0 = no notebook
        uint16 tenorDays;
        uint16 strikeBps;
        uint16 premiumBps;
        uint32 sigmaBps;
        uint32 rateBps;
        uint256 capital;
        bytes32 configHash; // hash of the full run settings the site used (rules, gate, roll); stored, not interpreted
    }

    struct Run {
        address author;
        uint32 notebook;
        Status status;
        address feed;
        uint80 entryRound;
        uint64 committedAt;
        uint64 expiry;
        uint16 strikeBps;
        uint16 premiumBps;
        uint32 sigmaBps;
        uint32 rateBps;
        uint256 entryPrice;
        uint256 strike;
        uint256 premium;
        uint256 units;
        uint256 capital;
        bytes32 configHash;
        uint80 settleRound;
        uint64 settleUpdatedAt;
        uint256 settlePrice;
        int256 holdResult;
        int256 hedgedResult;
        uint256 payout;
        address settledBy;
    }

    struct Tally {
        uint32 runs;
        uint32 settled;
        uint32 hedgeAhead; // settled runs where the hedged result beat holding alone
        uint32 putPaid; // settled runs where the put paid something
        int256 sumHold;
        int256 sumHedged;
    }

    struct Notebook {
        address owner;
        address pendingOwner;
        uint64 openedAt;
        bytes32 titleHash;
        Tally tally;
    }

    struct FeedRule {
        bool listed;
        uint32 maxAge;
    }

    mapping(address => FeedRule) public feedRule;
    address[] private _feeds;

    Run[] private _runs; // id = index + 1
    Notebook[] private _notebooks; // id = index + 1
    mapping(uint256 => mapping(address => bool)) public isWriter;
    mapping(address => Tally) private _authorTally;
    Tally private _bookTally;

    // ---------------------------------------------------------------- events

    event FeedListed(address indexed feed, uint32 maxAge);
    event NotebookOpened(uint256 indexed notebook, address indexed owner, bytes32 titleHash);
    event WriterSet(uint256 indexed notebook, address indexed writer, bool allowed);
    event NotebookOwnerProposed(uint256 indexed notebook, address indexed from, address indexed to);
    event NotebookOwnerAccepted(uint256 indexed notebook, address indexed from, address indexed to);
    event RunCommitted(
        uint256 indexed runId,
        address indexed author,
        uint256 indexed notebook,
        address feed,
        uint80 entryRound,
        uint256 entryPrice,
        uint256 strike,
        uint256 premium,
        uint256 units,
        uint64 expiry,
        uint16 tenorDays,
        uint32 sigmaBps,
        uint32 rateBps,
        bytes32 configHash
    );
    event RunSettled(
        uint256 indexed runId,
        address indexed author,
        uint256 indexed notebook,
        uint80 settleRound,
        uint256 settlePrice,
        int256 holdResult,
        int256 hedgedResult,
        uint256 payout,
        address settledBy
    );

    // ---------------------------------------------------------------- errors

    error NoFeeds();
    error TooManyFeeds();
    error BadFeed(address feed);
    error LengthMismatch();
    error CommitRefused(uint256 reasons);
    error SettleRefused(uint256 runId, uint256 reasons);
    error UnknownNotebook(uint256 notebook);
    error NotNotebookOwner(uint256 notebook);
    error NotPendingOwner(uint256 notebook);
    error ZeroAddress();
    error BatchTooLarge();

    // ---------------------------------------------------------------- setup

    /// @param feeds   Chainlink proxies (8 decimals) that runs may use. Fixed forever.
    /// @param maxAges Largest age in seconds of the entry round at commit time, per feed (stock feeds pause on weekends).
    constructor(address[] memory feeds, uint32[] memory maxAges) {
        if (feeds.length == 0) revert NoFeeds();
        if (feeds.length > MAX_FEEDS) revert TooManyFeeds();
        if (feeds.length != maxAges.length) revert LengthMismatch();
        for (uint256 i; i < feeds.length; ++i) {
            address f = feeds[i];
            if (f == address(0) || f.code.length == 0 || feedRule[f].listed || maxAges[i] == 0) revert BadFeed(f);
            if (IOvactFeed(f).decimals() != 8) revert BadFeed(f);
            feedRule[f] = FeedRule({listed: true, maxAge: maxAges[i]});
            _feeds.push(f);
            emit FeedListed(f, maxAges[i]);
        }
    }

    // ---------------------------------------------------------------- notebooks

    function openNotebook(bytes32 titleHash) external returns (uint256 id) {
        _notebooks.push();
        id = _notebooks.length;
        Notebook storage n = _notebooks[id - 1];
        n.owner = msg.sender;
        n.openedAt = uint64(block.timestamp);
        n.titleHash = titleHash;
        emit NotebookOpened(id, msg.sender, titleHash);
    }

    function setWriter(uint256 notebook, address writer, bool allowed) external {
        _ownedNotebook(notebook);
        if (writer == address(0)) revert ZeroAddress();
        isWriter[notebook][writer] = allowed;
        emit WriterSet(notebook, writer, allowed);
    }

    /// @notice Two-step hand-over of a notebook; address(0) withdraws a proposal.
    function proposeNotebookOwner(uint256 notebook, address to) external {
        Notebook storage n = _ownedNotebook(notebook);
        n.pendingOwner = to;
        emit NotebookOwnerProposed(notebook, msg.sender, to);
    }

    function acceptNotebookOwner(uint256 notebook) external {
        Notebook storage n = _notebook(notebook);
        if (n.pendingOwner != msg.sender || msg.sender == address(0)) revert NotPendingOwner(notebook);
        address from = n.owner;
        n.owner = msg.sender;
        n.pendingOwner = address(0);
        emit NotebookOwnerAccepted(notebook, from, msg.sender);
    }

    // ---------------------------------------------------------------- commit

    /// @notice Reasons a commit by `author` would be refused right now (0 = it would go through). Shown before signing.
    function checkCommit(address author, Commit calldata c) public view returns (uint256 bits) {
        FeedRule memory rule = feedRule[c.feed];
        if (!rule.listed) bits |= C_FEED_NOT_LISTED;
        if (c.tenorDays < MIN_TENOR_DAYS || c.tenorDays > MAX_TENOR_DAYS) bits |= C_TENOR;
        if (c.strikeBps < MIN_STRIKE_BPS || c.strikeBps > MAX_STRIKE_BPS) bits |= C_STRIKE;
        if (c.premiumBps == 0 || c.premiumBps > c.strikeBps) bits |= C_PREMIUM;
        if (c.strikeBps > OvactPayoffMath.BPS && c.premiumBps < c.strikeBps - OvactPayoffMath.BPS) bits |= C_PREMIUM_BELOW_INTRINSIC;
        if (c.capital < MIN_CAPITAL || c.capital > MAX_CAPITAL) bits |= C_CAPITAL;
        if (c.sigmaBps == 0 || c.sigmaBps > MAX_SIGMA_BPS) bits |= C_SIGMA;
        if (c.rateBps > MAX_RATE_BPS) bits |= C_RATE;
        if (c.notebook != 0) {
            if (c.notebook > _notebooks.length) bits |= C_NOTEBOOK_MISSING;
            else if (_notebooks[c.notebook - 1].owner != author && !isWriter[c.notebook][author]) bits |= C_NOT_WRITER;
        }
        if (rule.listed) {
            (bool ok, uint80 rid, uint256 price, uint256 updatedAt) = _latest(c.feed);
            if (!ok || rid == 0 || price == 0 || updatedAt == 0 || updatedAt > block.timestamp) bits |= C_PRICE_UNREADABLE;
            else if (block.timestamp - updatedAt > rule.maxAge) bits |= C_PRICE_STALE;
        }
    }

    /// @notice Commits a paper Protective Put run. The entry price is read here, from the feed, at this block.
    function commit(Commit calldata c) external returns (uint256 runId) {
        uint256 bits = checkCommit(msg.sender, c);
        if (bits != 0) revert CommitRefused(bits);
        (, uint80 rid, uint256 entry,) = _latest(c.feed);
        uint256 units = OvactPayoffMath.unitsFor(c.capital, entry);
        if (units == 0) revert CommitRefused(C_CAPITAL);

        _runs.push();
        runId = _runs.length;
        Run storage r = _runs[runId - 1];
        r.author = msg.sender;
        r.notebook = c.notebook;
        r.status = Status.Open;
        r.feed = c.feed;
        r.entryRound = rid;
        r.committedAt = uint64(block.timestamp);
        r.expiry = uint64(block.timestamp + uint256(c.tenorDays) * 1 days);
        r.strikeBps = c.strikeBps;
        r.premiumBps = c.premiumBps;
        r.sigmaBps = c.sigmaBps;
        r.rateBps = c.rateBps;
        r.entryPrice = entry;
        r.strike = entry.strikeOf(c.strikeBps);
        r.premium = entry.premiumOf(c.premiumBps);
        r.units = units;
        r.capital = c.capital;
        r.configHash = c.configHash;

        _authorTally[msg.sender].runs += 1;
        _bookTally.runs += 1;
        if (c.notebook != 0) _notebooks[c.notebook - 1].tally.runs += 1;

        emit RunCommitted(
            runId, msg.sender, c.notebook, c.feed, rid, entry, r.strike, r.premium, units, r.expiry, c.tenorDays, c.sigmaBps, c.rateBps, c.configHash
        );
    }

    // ---------------------------------------------------------------- settle

    /// @notice Reasons settling `runId` with feed round `roundId` would be refused (0 = it would go through).
    /// @dev The round must be the one that was current at expiry: its own update is at or before expiry and at or after the
    ///      entry round, and the round after it was published after expiry (or does not exist yet, in which case it must be
    ///      the feed's latest round, or the last round of a phase the feed has since left).
    function checkSettle(uint256 runId, uint80 roundId) public view returns (uint256 bits) {
        if (runId == 0 || runId > _runs.length) return S_NO_RUN;
        Run storage r = _runs[runId - 1];
        if (r.status != Status.Open) return S_ALREADY_SETTLED;
        if (block.timestamp < r.expiry) bits |= S_NOT_EXPIRED;
        if (roundId < r.entryRound) bits |= S_ROUND_BEFORE_ENTRY;
        (bool ok, uint256 price, uint256 updatedAt) = _round(r.feed, roundId);
        if (!ok || price == 0 || updatedAt == 0) return bits | S_ROUND_UNREADABLE;
        if (updatedAt > r.expiry) bits |= S_ROUND_AFTER_EXPIRY;
        (bool nextOk,, uint256 nextAt) = _round(r.feed, roundId + 1);
        if (nextOk && nextAt != 0) {
            if (nextAt <= r.expiry) bits |= S_NEXT_ROUND_NOT_AFTER_EXPIRY;
        } else {
            (bool lok, uint80 latestId,,) = _latest(r.feed);
            if (!lok) return bits | S_ROUND_UNREADABLE;
            if (latestId != roundId) {
                uint16 phase = OvactPayoffMath.phaseOf(roundId);
                if (OvactPayoffMath.phaseOf(latestId) <= phase) {
                    bits |= S_NOT_LAST_ROUND_AT_EXPIRY;
                } else {
                    (bool fok,, uint256 firstAt) = _round(r.feed, OvactPayoffMath.firstRoundOf(phase + 1));
                    if (!fok || firstAt == 0 || firstAt <= r.expiry) bits |= S_NOT_LAST_ROUND_AT_EXPIRY;
                }
            }
        }
    }

    /// @notice Settles an expired run with the round that was current at expiry. Anyone may call it.
    function settle(uint256 runId, uint80 roundId) public {
        uint256 bits = checkSettle(runId, roundId);
        if (bits != 0) revert SettleRefused(runId, bits);
        Run storage r = _runs[runId - 1];
        (, uint256 price, uint256 updatedAt) = _round(r.feed, roundId);
        (int256 hold, int256 hedged, uint256 payout) = OvactPayoffMath.results(r.entryPrice, price, r.strike, r.premium, r.units);

        r.status = Status.Settled;
        r.settleRound = roundId;
        r.settleUpdatedAt = uint64(updatedAt);
        r.settlePrice = price;
        r.holdResult = hold;
        r.hedgedResult = hedged;
        r.payout = payout;
        r.settledBy = msg.sender;

        _count(_authorTally[r.author], hold, hedged, payout);
        _count(_bookTally, hold, hedged, payout);
        if (r.notebook != 0) _count(_notebooks[r.notebook - 1].tally, hold, hedged, payout);

        emit RunSettled(runId, r.author, r.notebook, roundId, price, hold, hedged, payout, msg.sender);
    }

    function settleMany(uint256[] calldata runIds, uint80[] calldata roundIds) external {
        if (runIds.length != roundIds.length) revert LengthMismatch();
        if (runIds.length > MAX_BATCH) revert BatchTooLarge();
        for (uint256 i; i < runIds.length; ++i) settle(runIds[i], roundIds[i]);
    }

    // ---------------------------------------------------------------- views

    function runCount() external view returns (uint256) {
        return _runs.length;
    }

    function notebookCount() external view returns (uint256) {
        return _notebooks.length;
    }

    function getRun(uint256 runId) external view returns (Run memory) {
        if (runId == 0 || runId > _runs.length) revert SettleRefused(runId, S_NO_RUN);
        return _runs[runId - 1];
    }

    function getNotebook(uint256 notebook) external view returns (Notebook memory) {
        return _notebook(notebook);
    }

    function authorTally(address author) external view returns (Tally memory) {
        return _authorTally[author];
    }

    function bookTally() external view returns (Tally memory) {
        return _bookTally;
    }

    function listedFeeds() external view returns (address[] memory) {
        return _feeds;
    }

    /// @notice Floor per unit of a run (strike minus premium), in feed units.
    function floorOf(uint256 runId) external view returns (uint256) {
        if (runId == 0 || runId > _runs.length) revert SettleRefused(runId, S_NO_RUN);
        Run storage r = _runs[runId - 1];
        return OvactPayoffMath.floorOf(r.strike, r.premium);
    }

    // ---------------------------------------------------------------- internals

    function _count(Tally storage t, int256 hold, int256 hedged, uint256 payout) private {
        t.settled += 1;
        t.sumHold += hold;
        t.sumHedged += hedged;
        if (hedged > hold) t.hedgeAhead += 1;
        if (payout > 0) t.putPaid += 1;
    }

    function _notebook(uint256 notebook) private view returns (Notebook storage) {
        if (notebook == 0 || notebook > _notebooks.length) revert UnknownNotebook(notebook);
        return _notebooks[notebook - 1];
    }

    function _ownedNotebook(uint256 notebook) private view returns (Notebook storage n) {
        n = _notebook(notebook);
        if (n.owner != msg.sender) revert NotNotebookOwner(notebook);
    }

    function _latest(address feed) private view returns (bool ok, uint80 rid, uint256 price, uint256 updatedAt) {
        try IOvactFeed(feed).latestRoundData() returns (uint80 id, int256 answer, uint256, uint256 at, uint80) {
            if (answer <= 0) return (false, 0, 0, 0);
            return (true, id, uint256(answer), at);
        } catch {
            return (false, 0, 0, 0);
        }
    }

    function _round(address feed, uint80 roundId) private view returns (bool ok, uint256 price, uint256 updatedAt) {
        try IOvactFeed(feed).getRoundData(roundId) returns (uint80, int256 answer, uint256, uint256 at, uint80) {
            if (answer <= 0) return (false, 0, at);
            return (true, uint256(answer), at);
        } catch {
            return (false, 0, 0);
        }
    }
}
