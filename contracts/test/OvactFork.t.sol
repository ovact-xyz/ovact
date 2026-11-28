// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {OvactPaperBook, IOvactFeed} from "../src/OvactPaperBook.sol";

/// @notice Against the real Robinhood Chain feeds (run with --fork-url <rh rpc> --evm-version cancun).
contract OvactForkTest is Test {
    address constant ETH_USD = 0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9;
    address constant NVDA_USD = 0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15;
    address constant TSLA_USD = 0x4A1166a659A55625345e9515b32adECea5547C38;
    address constant AAPL_USD = 0x6B22A786bAa607d76728168703a39Ea9C99f2cD0;
    address constant SPY_USD = 0x319724394D3A0e3669269846abE664Cd621f9f6A;
    address constant QQQ_USD = 0x80901d846d5D7B030F26B480776EE3b29374C2ae;
    OvactPaperBook book;

    function setUp() public {
        address[] memory f = new address[](6);
        f[0] = ETH_USD;
        f[1] = NVDA_USD;
        f[2] = TSLA_USD;
        f[3] = AAPL_USD;
        f[4] = SPY_USD;
        f[5] = QQQ_USD;
        uint32[] memory a = new uint32[](6);
        a[0] = 1 days;
        for (uint256 i = 1; i < 6; ++i) a[i] = 4 days;
        book = new OvactPaperBook(f, a);
    }

    function _c(address feed) internal pure returns (OvactPaperBook.Commit memory) {
        return OvactPaperBook.Commit({
            feed: feed, notebook: 0, tenorDays: 30, strikeBps: 9300, premiumBps: 424, sigmaBps: 6655, rateBps: 400, capital: 10_000e8, configHash: keccak256("fork")
        });
    }

    function test_fork_commit_reads_the_real_feed_and_settles_from_the_latest_round() public {
        (uint80 rid, int256 answer,, uint256 at,) = IOvactFeed(ETH_USD).latestRoundData();
        assertGt(answer, 0);
        assertEq(book.checkCommit(address(this), _c(ETH_USD)), 0);
        uint256 g = gasleft();
        uint256 id = book.commit(_c(ETH_USD));
        emit log_named_uint("commit gas", g - gasleft());
        OvactPaperBook.Run memory r = book.getRun(id);
        assertEq(r.entryPrice, uint256(answer));
        assertEq(r.entryRound, rid);
        assertGe(block.timestamp, at);
        vm.warp(r.expiry + 1);
        // No newer round exists on the fork, so the latest round is the one current at expiry.
        assertEq(book.checkSettle(id, rid), 0);
        assertTrue(book.checkSettle(id, rid - 1) != 0);
        g = gasleft();
        book.settle(id, rid);
        emit log_named_uint("settle gas", g - gasleft());
        assertEq(book.getRun(id).holdResult, 0);
    }

    function test_fork_every_stock_feed_answers() public view {
        address[] memory f = book.listedFeeds();
        assertEq(f.length, 6);
        for (uint256 i; i < f.length; ++i) {
            (, int256 a,,,) = IOvactFeed(f[i]).latestRoundData();
            assertGt(a, 0);
            assertEq(IOvactFeed(f[i]).decimals(), 8);
        }
    }

    function test_fork_a_past_round_proves_the_price_at_its_time() public {
        (uint80 rid,,,,) = IOvactFeed(ETH_USD).latestRoundData();
        uint256 id = book.commit(_c(ETH_USD));
        // A later run's entry is the latest round; an earlier round is refused as "before entry".
        vm.warp(block.timestamp + 31 days);
        assertTrue(book.checkSettle(id, rid - 5) & book.S_ROUND_BEFORE_ENTRY() != 0);
    }
}
