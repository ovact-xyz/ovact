// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title OvactPayoffMath
/// @notice Pure arithmetic of a paper Protective Put: one long unit of the underlying plus one long put, against the same unit
///         held alone. Prices are in the feed's own units (Chainlink USD feeds on Robinhood Chain use 8 decimals); position size
///         is in 1e18 "units" of the underlying. Nothing here touches tokens or funds: it only computes a paper result.
library OvactPayoffMath {
    uint256 internal constant BPS = 10_000;
    uint256 internal constant ONE = 1e18;

    /// @notice Strike from the entry price and the strike as basis points of entry (9300 = 7% below entry).
    function strikeOf(uint256 entryPrice, uint256 strikeBps) internal pure returns (uint256) {
        return (entryPrice * strikeBps) / BPS;
    }

    /// @notice Modelled premium per unit, rounded up so a paper hedge is never cheaper than its recorded basis points.
    function premiumOf(uint256 entryPrice, uint256 premiumBps) internal pure returns (uint256) {
        return (entryPrice * premiumBps + BPS - 1) / BPS;
    }

    /// @notice Units of the underlying that a virtual capital buys at the entry price (both in feed units), 1e18 scaled.
    function unitsFor(uint256 capital, uint256 entryPrice) internal pure returns (uint256) {
        return (capital * ONE) / entryPrice;
    }

    /// @notice What one put pays at expiry.
    function putPayoff(uint256 strike, uint256 settlePrice) internal pure returns (uint256) {
        return strike > settlePrice ? strike - settlePrice : 0;
    }

    /// @notice Lowest value per unit the hedged position can end at: the strike minus what the put cost.
    function floorOf(uint256 strike, uint256 premium) internal pure returns (uint256) {
        return strike > premium ? strike - premium : 0;
    }

    /// @notice Paper results for `units` (1e18 scaled), in feed units of value.
    /// @return hold   (settle - entry) * units: the underlying held alone.
    /// @return hedged hold + put payout - premium: the same holding with the put.
    /// @return payout what the puts paid in total.
    function results(uint256 entryPrice, uint256 settlePrice, uint256 strike, uint256 premium, uint256 units)
        internal
        pure
        returns (int256 hold, int256 hedged, uint256 payout)
    {
        int256 move = int256(settlePrice) - int256(entryPrice);
        hold = (move * int256(units)) / int256(ONE);
        payout = (putPayoff(strike, settlePrice) * units) / ONE;
        uint256 cost = (premium * units + ONE - 1) / ONE;
        hedged = hold + int256(payout) - int256(cost);
    }

    /// @notice A Chainlink proxy round id is (phase << 64) | aggregator round.
    function phaseOf(uint80 roundId) internal pure returns (uint16) {
        return uint16(roundId >> 64);
    }

    function firstRoundOf(uint16 phase) internal pure returns (uint80) {
        return (uint80(phase) << 64) | 1;
    }
}
