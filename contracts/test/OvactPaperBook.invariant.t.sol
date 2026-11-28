// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {OvactPaperBook} from "../src/OvactPaperBook.sol";
import {OvactMockFeed} from "./OvactMocks.sol";

/// @notice Random commits, price rounds, time jumps and settle attempts (right and wrong rounds).
contract OvactBookActor is Test {
    OvactPaperBook public book;
    OvactMockFeed public feed;
    uint256 public settledSeen;
    int256 public sumHoldSeen;
    int256 public sumHedgedSeen;
    uint80[] public pushed;

    constructor(OvactPaperBook b, OvactMockFeed f) {
        book = b;
        feed = f;
    }

    function commit(uint16 tenor, uint16 strikeBps, uint16 premiumBps, uint96 capital) external {
        if (block.timestamp > 0) feed.pushNow(int256(1000e8 + (uint256(keccak256(abi.encode(block.timestamp, tenor))) % 4000e8)));
        OvactPaperBook.Commit memory c = OvactPaperBook.Commit({
            feed: address(feed),
            notebook: 0,
            tenorDays: uint16(bound(tenor, 1, 60)),
            strikeBps: uint16(bound(strikeBps, 5000, 12_000)),
            premiumBps: 0,
            sigmaBps: 6000,
            rateBps: 300,
            capital: bound(capital, 1e8, 1e14),
            configHash: bytes32(uint256(tenor))
        });
        uint256 lo = c.strikeBps > 10_000 ? c.strikeBps - 10_000 : 1;
        c.premiumBps = uint16(bound(premiumBps, lo == 0 ? 1 : lo, c.strikeBps));
        book.commit(c);
    }

    function tick(uint32 dt, uint64 px) external {
        vm.warp(block.timestamp + bound(dt, 1 hours, 9 days));
        pushed.push(feed.pushNow(int256(bound(px, 100e8, 9000e8))));
    }

    function settleAny(uint256 runSeed, uint256 roundSeed) external {
        uint256 n = book.runCount();
        if (n == 0 || pushed.length == 0) return;
        uint256 id = bound(runSeed, 1, n);
        uint80 rid = pushed[bound(roundSeed, 0, pushed.length - 1)];
        if (book.checkSettle(id, rid) != 0) {
            vm.expectRevert();
            book.settle(id, rid);
            return;
        }
        book.settle(id, rid);
        OvactPaperBook.Run memory r = book.getRun(id);
        settledSeen += 1;
        sumHoldSeen += r.holdResult;
        sumHedgedSeen += r.hedgedResult;
    }
}

contract OvactPaperBookInvariantTest is Test {
    OvactPaperBook book;
    OvactMockFeed feed;
    OvactBookActor actor;

    function setUp() public {
        vm.warp(1_790_000_000);
        feed = new OvactMockFeed(8);
        feed.pushNow(2000e8);
        address[] memory f = new address[](1);
        f[0] = address(feed);
        uint32[] memory a = new uint32[](1);
        a[0] = 10 days;
        book = new OvactPaperBook(f, a);
        actor = new OvactBookActor(book, feed);
        targetContract(address(actor));
    }

    function invariant_tallies_match_settlements() public view {
        OvactPaperBook.Tally memory t = book.bookTally();
        assertEq(t.runs, book.runCount());
        assertLe(t.settled, t.runs);
        assertLe(t.hedgeAhead, t.settled);
        assertLe(t.putPaid, t.settled);
        assertEq(t.settled, actor.settledSeen());
        assertEq(t.sumHold, actor.sumHoldSeen());
        assertEq(t.sumHedged, actor.sumHedgedSeen());
    }

    function invariant_settled_runs_used_a_round_inside_the_window() public view {
        uint256 n = book.runCount();
        for (uint256 i = 1; i <= n && i <= 40; ++i) {
            OvactPaperBook.Run memory r = book.getRun(i);
            if (r.status != OvactPaperBook.Status.Settled) continue;
            assertLe(r.settleUpdatedAt, r.expiry);
            assertGe(r.settleRound, r.entryRound);
            assertGe(r.hedgedResult - r.holdResult + int256((r.premium * r.units + 1e18 - 1) / 1e18), 0);
        }
    }

    function invariant_holds_no_ether() public view {
        assertEq(address(book).balance, 0);
    }
}
