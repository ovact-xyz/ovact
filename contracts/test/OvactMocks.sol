// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice A Chainlink-like proxy for tests: rounds with phases, getRoundData reverts for a round that does not exist
///         (as the real proxy does: "No data present").
contract OvactMockFeed {
    struct R {
        int256 answer;
        uint256 updatedAt;
    }

    uint8 public decimals = 8;
    uint16 public phase = 1;
    uint64 public last; // aggregator round of the current phase
    mapping(uint80 => R) public rounds;
    bool public broken;

    constructor(uint8 d) {
        decimals = d;
    }

    function push(int256 answer, uint256 at) public returns (uint80 id) {
        last += 1;
        id = (uint80(phase) << 64) | last;
        rounds[id] = R(answer, at);
    }

    function pushNow(int256 answer) external returns (uint80) {
        return push(answer, block.timestamp);
    }

    /// @notice Moves the proxy to a new phase (a new aggregator); its first round is pushed by the caller.
    function nextPhase() external {
        phase += 1;
        last = 0;
    }

    function setBroken(bool b) external {
        broken = b;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        require(!broken, "broken");
        uint80 id = (uint80(phase) << 64) | last;
        R memory r = rounds[id];
        return (id, r.answer, r.updatedAt, r.updatedAt, id);
    }

    function getRoundData(uint80 id) external view returns (uint80, int256, uint256, uint256, uint80) {
        require(!broken, "broken");
        R memory r = rounds[id];
        require(r.updatedAt != 0, "No data present");
        return (id, r.answer, r.updatedAt, r.updatedAt, id);
    }
}
