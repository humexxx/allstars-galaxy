/**
 * A "no" the user should read: the method is disabled, the funds are not
 * there, somebody else approved it first. `safe()` hands its message to the
 * client; any other error stays "Action failed", because a driver or
 * constraint message must not reach the browser.
 */
export class Refusal extends Error {}
