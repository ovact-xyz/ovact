// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {OvactPaperBook} from "../src/OvactPaperBook.sol";
import {OvactPayoffMath} from "../src/OvactPayoffMath.sol";
import {OvactMockFeed} from "./OvactMocks.sol";

contract OvactPayoffHarness {
    function results(uint256 e, uint256 s, uint256 k, uint256 p, uint256 u) external pure returns (int256, int256, uint256) {
        return OvactPayoffMath.results(e, s, k, p, u);
    }
}

contract OvactPaperBookTest is Test {
    OvactPaperBook book;
    OvactMockFeed eth;
    OvactMockFeed stock;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA201);

    uint256 constant T0 = 1_790_000_000;

    function setUp() public {
        vm.warp(T0);
        eth = new OvactMockFeed(8);
        stock = new OvactMockFeed(8);
        eth.push(3000e8, T0 - 60);
        stock.push(180e8, T0 - 3600);
        address[] memory f = new address[](2);
        f[0] = address(eth);
        f[1] = address(stock);
        uint32[] memory a = new uint32[](2);
        a[0] = 1 days;
        a[1] = 4 days;
        book = new OvactPaperBook(f, a);
    }

    function _c(address feed) internal pure returns (OvactPaperBook.Commit memory c) {
        c = OvactPaperBook.Commit({
            feed: feed,
            notebook: 0,
            tenorDays: 30,
            strikeBps: 9300,
            premiumBps: 180,
            sigmaBps: 5500,
            rateBps: 400,
            capital: 10_000e8,
            configHash: keccak256("preset:eth-30d-7otm")
        });
    }

    // ------------------------------------------------------------ constructor

    function test_constructor_rejects_bad_setups() public {
        address[] memory none = new address[](0);
        uint32[] memory noneA = new uint32[](0);
        vm.expectRevert(OvactPaperBook.NoFeeds.selector);
        new OvactPaperBook(none, noneA);

        address[] memory f = new address[](1);
        uint32[] memory a = new uint32[](2);
        f[0] = address(eth);
        vm.expectRevert(OvactPaperBook.LengthMismatch.selector);
        new OvactPaperBook(f, a);

        uint32[] memory a1 = new uint32[](1);
        a1[0] = 0;
        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.BadFeed.selector, address(eth)));
        new OvactPaperBook(f, a1);

        a1[0] = 1 days;
        f[0] = address(0xBEEF); // no code
        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.BadFeed.selector, address(0xBEEF)));
        new OvactPaperBook(f, a1);

        OvactMockFeed d18 = new OvactMockFeed(18);
        f[0] = address(d18);
        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.BadFeed.selector, address(d18)));
        new OvactPaperBook(f, a1);

        address[] memory dup = new address[](2);
        uint32[] memory a2 = new uint32[](2);
        dup[0] = address(eth);
        dup[1] = address(eth);
        a2[0] = 1;
        a2[1] = 1;
        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.BadFeed.selector, address(eth)));
        new OvactPaperBook(dup, a2);
    }

    function test_listed_feeds() public view {
        address[] memory f = book.listedFeeds();
        assertEq(f.length, 2);
        assertEq(f[0], address(eth));
        (bool listed, uint32 maxAge) = book.feedRule(address(stock));
        assertTrue(listed);
        assertEq(maxAge, 4 days);
    }

    // ------------------------------------------------------------ commit

    function test_commit_reads_entry_on_chain() public {
        vm.prank(alice);
        uint256 id = book.commit(_c(address(eth)));
        assertEq(id, 1);
        OvactPaperBook.Run memory r = book.getRun(1);
        assertEq(r.author, alice);
        assertEq(uint8(r.status), uint8(OvactPaperBook.Status.Open));
        assertEq(r.entryPrice, 3000e8);
        assertEq(r.strike, 2790e8);
        assertEq(r.premium, 54e8);
        assertEq(r.units, uint256(10_000e8 * 1e18) / 3000e8);
        assertEq(r.expiry, T0 + 30 days);
        assertEq(r.entryRound, (uint80(1) << 64) | 1);
        assertEq(book.floorOf(1), 2790e8 - 54e8);
        assertEq(book.authorTally(alice).runs, 1);
        assertEq(book.bookTally().runs, 1);
    }

    function test_commit_emits_event() public {
        OvactPaperBook.Commit memory c = _c(address(eth));
        vm.expectEmit(true, true, true, true);
        emit OvactPaperBook.RunCommitted(
            1, alice, 0, address(eth), (uint80(1) << 64) | 1, 3000e8, 2790e8, 54e8, uint256(10_000e8 * 1e18) / 3000e8, uint64(T0 + 30 days), 30, 5500, 400, c.configHash
        );
        vm.prank(alice);
        book.commit(c);
    }

    function test_checkCommit_bits() public {
        OvactPaperBook.Commit memory c = _c(address(0x1234));
        c.tenorDays = 0;
        c.strikeBps = 4000;
        c.premiumBps = 0;
        c.capital = 1;
        c.sigmaBps = 0;
        c.rateBps = 6000;
        c.notebook = 9;
        uint256 bits = book.checkCommit(alice, c);
        assertEq(
            bits,
            book.C_FEED_NOT_LISTED() | book.C_TENOR() | book.C_STRIKE() | book.C_PREMIUM() | book.C_CAPITAL() | book.C_SIGMA() | book.C_RATE()
                | book.C_NOTEBOOK_MISSING()
        );
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.CommitRefused.selector, bits));
        book.commit(c);
    }

    function test_premium_bounds() public {
        OvactPaperBook.Commit memory c = _c(address(eth));
        c.premiumBps = 9301; // more than the strike
        assertEq(book.checkCommit(alice, c), book.C_PREMIUM());
        c.strikeBps = 11_000; // 10% in the money: premium must be at least 1000 bps
        c.premiumBps = 999;
        assertEq(book.checkCommit(alice, c), book.C_PREMIUM_BELOW_INTRINSIC());
        c.premiumBps = 1000;
        assertEq(book.checkCommit(alice, c), 0);
    }

    function test_stale_and_broken_prices() public {
        vm.warp(T0 + 1 days + 61);
        assertEq(book.checkCommit(alice, _c(address(eth))), book.C_PRICE_STALE());
        // stock feed allows 4 days (weekends)
        assertEq(book.checkCommit(alice, _c(address(stock))), 0);
        eth.setBroken(true);
        assertEq(book.checkCommit(alice, _c(address(eth))), book.C_PRICE_UNREADABLE());
        eth.setBroken(false);
        eth.push(-1, block.timestamp);
        assertEq(book.checkCommit(alice, _c(address(eth))), book.C_PRICE_UNREADABLE());
        eth.push(3000e8, block.timestamp + 100); // from the future
        assertEq(book.checkCommit(alice, _c(address(eth))), book.C_PRICE_UNREADABLE());
    }

    function test_no_value_accepted() public {
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        (bool ok,) = address(book).call{value: 1 wei}("");
        assertFalse(ok);
        assertEq(address(book).balance, 0);
    }

    // ------------------------------------------------------------ notebooks

    function test_notebook_writers_and_handover() public {
        vm.prank(alice);
        uint256 nb = book.openNotebook(keccak256("ETH hedges"));
        OvactPaperBook.Commit memory c = _c(address(eth));
        c.notebook = uint32(nb);
        assertEq(book.checkCommit(bob, c), book.C_NOT_WRITER());
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.NotNotebookOwner.selector, nb));
        book.setWriter(nb, bob, true);
        vm.prank(alice);
        book.setWriter(nb, bob, true);
        vm.prank(bob);
        book.commit(c);
        assertEq(book.getNotebook(nb).tally.runs, 1);

        vm.prank(alice);
        book.setWriter(nb, bob, false);
        assertEq(book.checkCommit(bob, c), book.C_NOT_WRITER());

        vm.prank(alice);
        book.proposeNotebookOwner(nb, carol);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.NotPendingOwner.selector, nb));
        book.acceptNotebookOwner(nb);
        vm.prank(carol);
        book.acceptNotebookOwner(nb);
        assertEq(book.getNotebook(nb).owner, carol);
        assertEq(book.checkCommit(alice, c), book.C_NOT_WRITER());
        assertEq(book.checkCommit(carol, c), 0);

        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.UnknownNotebook.selector, 7));
        book.getNotebook(7);
        vm.prank(carol);
        vm.expectRevert(OvactPaperBook.ZeroAddress.selector);
        book.setWriter(nb, address(0), true);
    }

    // ------------------------------------------------------------ settle

    function _commitEth() internal returns (uint256 id) {
        vm.prank(alice);
        id = book.commit(_c(address(eth)));
    }

    function test_settle_before_expiry_refused() public {
        uint256 id = _commitEth();
        uint80 rid = eth.pushNow(2500e8);
        assertEq(book.checkSettle(id, rid) & book.S_NOT_EXPIRED(), book.S_NOT_EXPIRED());
        vm.expectRevert();
        book.settle(id, rid);
    }

    function test_settle_with_round_current_at_expiry_put_pays() public {
        uint256 id = _commitEth();
        OvactPaperBook.Run memory r0 = book.getRun(id);
        eth.push(2900e8, T0 + 10 days);
        uint80 atExpiry = eth.push(2500e8, T0 + 29 days);
        eth.push(3500e8, T0 + 31 days); // published after expiry
        vm.warp(T0 + 32 days);

        // Choosing the later, nicer round is refused, and so is an earlier one.
        assertEq(book.checkSettle(id, atExpiry + 1), book.S_ROUND_AFTER_EXPIRY());
        assertEq(book.checkSettle(id, atExpiry - 1), book.S_NEXT_ROUND_NOT_AFTER_EXPIRY());

        vm.prank(carol); // anyone
        book.settle(id, atExpiry);
        OvactPaperBook.Run memory r = book.getRun(id);
        assertEq(uint8(r.status), uint8(OvactPaperBook.Status.Settled));
        assertEq(r.settlePrice, 2500e8);
        assertEq(r.settledBy, carol);
        int256 hold = (int256(2500e8) - int256(3000e8)) * int256(r0.units) / 1e18;
        assertEq(r.holdResult, hold);
        uint256 payout = (uint256(2790e8 - 2500e8) * r0.units) / 1e18;
        assertEq(r.payout, payout);
        uint256 cost = (54e8 * r0.units + 1e18 - 1) / 1e18;
        assertEq(r.hedgedResult, hold + int256(payout) - int256(cost));
        assertGt(r.hedgedResult, r.holdResult);
        OvactPaperBook.Tally memory t = book.authorTally(alice);
        assertEq(t.settled, 1);
        assertEq(t.hedgeAhead, 1);
        assertEq(t.putPaid, 1);
        assertEq(t.sumHold, hold);

        assertEq(book.checkSettle(id, atExpiry), book.S_ALREADY_SETTLED());
        vm.expectRevert(abi.encodeWithSelector(OvactPaperBook.SettleRefused.selector, id, book.S_ALREADY_SETTLED()));
        book.settle(id, atExpiry);
    }

    function test_settle_price_rises_hedge_costs_premium() public {
        uint256 id = _commitEth();
        uint80 rid = eth.push(3300e8, T0 + 20 days);
        vm.warp(T0 + 30 days);
        book.settle(id, rid); // latest round, no newer one
        OvactPaperBook.Run memory r = book.getRun(id);
        assertEq(r.payout, 0);
        assertLt(r.hedgedResult, r.holdResult);
        assertEq(book.authorTally(alice).hedgeAhead, 0);
    }

    function test_settle_entry_round_itself_when_feed_quiet() public {
        uint256 id = _commitEth();
        OvactPaperBook.Run memory r = book.getRun(id);
        vm.warp(T0 + 40 days);
        book.settle(id, r.entryRound);
        assertEq(book.getRun(id).holdResult, 0);
    }

    function test_round_before_entry_refused() public {
        eth.push(3100e8, T0 - 30);
        uint256 id = _commitEth();
        vm.warp(T0 + 31 days);
        uint80 old = (uint80(1) << 64) | 1;
        assertTrue(book.checkSettle(id, old) & book.S_ROUND_BEFORE_ENTRY() != 0);
    }

    function test_unknown_round_and_run() public {
        uint256 id = _commitEth();
        vm.warp(T0 + 31 days);
        assertEq(book.checkSettle(id, (uint80(1) << 64) | 99), book.S_ROUND_UNREADABLE());
        assertEq(book.checkSettle(42, 1), book.S_NO_RUN());
        assertEq(book.checkSettle(0, 1), book.S_NO_RUN());
    }

    function test_phase_change_after_expiry() public {
        uint256 id = _commitEth();
        uint80 lastOld = eth.push(2800e8, T0 + 5 days);
        eth.nextPhase();
        uint80 firstNew = eth.push(2700e8, T0 + 35 days);
        vm.warp(T0 + 36 days);
        assertEq(book.checkSettle(id, lastOld), 0);
        assertTrue(book.checkSettle(id, firstNew) & book.S_ROUND_AFTER_EXPIRY() != 0);
        book.settle(id, lastOld);
        assertEq(book.getRun(id).settlePrice, 2800e8);
    }

    function test_phase_change_before_expiry_old_round_refused() public {
        uint256 id = _commitEth();
        uint80 lastOld = eth.push(2800e8, T0 + 5 days);
        eth.nextPhase();
        uint80 firstNew = eth.push(2700e8, T0 + 10 days);
        vm.warp(T0 + 36 days);
        assertEq(book.checkSettle(id, lastOld), book.S_NOT_LAST_ROUND_AT_EXPIRY());
        assertEq(book.checkSettle(id, firstNew), 0);
    }

    function test_settleMany() public {
        uint256 a = _commitEth();
        vm.prank(bob);
        uint256 b = book.commit(_c(address(stock)));
        uint80 er = eth.push(2000e8, T0 + 29 days);
        uint80 sr = stock.push(200e8, T0 + 29 days);
        vm.warp(T0 + 31 days);
        uint256[] memory ids = new uint256[](2);
        uint80[] memory rs = new uint80[](2);
        ids[0] = a;
        ids[1] = b;
        rs[0] = er;
        rs[1] = sr;
        book.settleMany(ids, rs);
        assertEq(book.bookTally().settled, 2);
        uint80[] memory bad = new uint80[](1);
        vm.expectRevert(OvactPaperBook.LengthMismatch.selector);
        book.settleMany(ids, bad);
    }

    // ------------------------------------------------------------ fuzz

    function testFuzz_payoff_identities(uint256 entry, uint256 settlePx, uint16 strikeBps, uint16 premiumBps, uint256 capital) public {
        entry = bound(entry, 1e6, 1e14);
        settlePx = bound(settlePx, 1, 1e15);
        strikeBps = uint16(bound(strikeBps, 5000, 12_000));
        premiumBps = uint16(bound(premiumBps, 1, strikeBps));
        capital = bound(capital, 1e8, 1e17);
        OvactPayoffHarness h = new OvactPayoffHarness();
        uint256 k = OvactPayoffMath.strikeOf(entry, strikeBps);
        uint256 p = OvactPayoffMath.premiumOf(entry, premiumBps);
        uint256 u = OvactPayoffMath.unitsFor(capital, entry);
        (int256 hold, int256 hedged, uint256 payout) = h.results(entry, settlePx, k, p, u);
        uint256 cost = (p * u + 1e18 - 1) / 1e18;
        assertEq(hedged - hold, int256(payout) - int256(cost));
        if (settlePx >= k) assertEq(payout, 0);
        // The floor: hedged result never below (strike - premium - entry) * units, allowing rounding of a few units.
        int256 floorLine = ((int256(k) - int256(p) - int256(entry)) * int256(u)) / 1e18;
        assertGe(hedged + 3, floorLine);
        // Holding alone has no floor: below the strike the hedge is ahead, except when the premium is bigger than the drop.
        if (settlePx < k) assertGe(int256(payout), 0);
    }

    function testFuzz_only_the_round_at_expiry_settles(uint8 nBefore, uint8 nAfter, uint8 pick, uint32 gapSeed) public {
        nBefore = uint8(bound(nBefore, 0, 12));
        nAfter = uint8(bound(nAfter, 0, 6));
        uint256 id = _commitEth();
        uint64 expiry = book.getRun(id).expiry;
        uint256 t = T0;
        uint80[] memory all = new uint80[](1 + uint256(nBefore) + nAfter);
        all[0] = book.getRun(id).entryRound;
        uint256 span = (expiry - T0) / (uint256(nBefore) + 1);
        for (uint256 i; i < nBefore; ++i) {
            t += span;
            all[1 + i] = eth.push(int256(2000e8 + (uint256(keccak256(abi.encode(gapSeed, i))) % 2000e8)), t);
        }
        uint80 correct = all[nBefore];
        t = expiry;
        for (uint256 i; i < nAfter; ++i) {
            t += 1 + (gapSeed % 3 days);
            all[1 + nBefore + i] = eth.push(3000e8, t);
        }
        vm.warp(t + 1);
        uint80 chosen = all[bound(pick, 0, all.length - 1)];
        uint256 bits = book.checkSettle(id, chosen);
        if (chosen == correct) assertEq(bits, 0);
        else assertTrue(bits != 0);
    }
}
