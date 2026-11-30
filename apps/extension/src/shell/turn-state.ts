export type TurnState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "waitingForUser"
  | "problem"
  | "ended";

export type TurnAction =
  | { type: "start" }
  | { type: "turn-committed" }
  | { type: "acknowledged" }
  | { type: "target-shown" }
  | { type: "next-step" }
  | { type: "barge-in" }
  | { type: "problem" }
  | { type: "recover" }
  | { type: "call-end" }
  | { type: "reset" };

export interface TurnTransition {
  state: TurnState;
  allowed: boolean;
}

const ALLOWED: Record<TurnState, TurnAction["type"][]> = {
  idle: ["start", "problem", "reset"],
  listening: ["turn-committed", "barge-in", "problem", "call-end", "reset"],
  thinking: ["acknowledged", "barge-in", "problem", "call-end", "reset"],
  speaking: ["target-shown", "barge-in", "problem", "call-end", "reset"],
  waitingForUser: ["next-step", "barge-in", "problem", "call-end", "reset"],
  problem: ["recover", "call-end", "reset"],
  ended: ["start", "reset"],
};

const NEXT: Record<TurnAction["type"], TurnState> = {
  start: "listening",
  "turn-committed": "thinking",
  acknowledged: "speaking",
  "target-shown": "waitingForUser",
  "next-step": "thinking",
  "barge-in": "listening",
  problem: "problem",
  recover: "idle",
  "call-end": "ended",
  reset: "idle",
};

export function reduceTurnState(state: TurnState, action: TurnAction): TurnState {
  return ALLOWED[state].includes(action.type) ? NEXT[action.type] : state;
}

export function transitionTurnState(
  state: TurnState,
  action: TurnAction,
): TurnTransition {
  const next = reduceTurnState(state, action);
  return { state: next, allowed: next !== state };
}

export interface TurnStateMachine {
  readonly state: TurnState;
  dispatch(action: TurnAction): TurnState;
  reset(): TurnState;
}

export function createTurnStateMachine(initial: TurnState = "idle"): TurnStateMachine {
  let state = initial;
  return {
    get state() {
      return state;
    },
    dispatch(action) {
      state = reduceTurnState(state, action);
      return state;
    },
    reset() {
      state = "idle";
      return state;
    },
  };
}
