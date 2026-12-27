const { TestEnvironment } = require('jest-expo/src/preset/nativeEnvironment');

// Expo's setup swaps global fetch for a stubbed native one; keep Node's so MSW can intercept it.
class NodeFetchEnvironment extends TestEnvironment {
  constructor(...args) {
    super(...args);
    const { fetch, Request, Response, Headers } = this.global;
    this.global.__nodeFetch = { fetch, Request, Response, Headers };
  }
}

module.exports = NodeFetchEnvironment;
