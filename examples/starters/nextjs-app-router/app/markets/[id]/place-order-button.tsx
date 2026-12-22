'use client';

/**
 * Client component — interactive button that calls a server action.
 * The KashClient stays server-side; the action handles the SDK call.
 *
 * State machine: idle → submitting → placed | awaiting_confirmation | unknown | error
 */

import { useState, useTransition } from 'react';

import { confirmHighValueTrade, placeTrade } from '@/app/actions';

type State =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'placed'; tradeId: string }
  | { kind: 'awaiting_confirmation'; tradeId: string; confirmationToken: string }
  | { kind: 'unknown' }
  | { kind: 'error'; message: string };

/**
 * The id of the order that is still open under `name`, saved before it is
 * sent: pressing the button again after a lost answer, also after a reload,
 * repeats that order instead of placing another.
 */
function openOrderId(name: string): string {
  const id = localStorage.getItem(name) ?? crypto.randomUUID();
  localStorage.setItem(name, id);
  return id;
}

export function PlaceOrderButton(props: {
  readonly marketId: string;
  readonly outcomeIndex: number;
  readonly amountUsdc: string;
}) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [pending, startTransition] = useTransition();

  function submit() {
    setState({ kind: 'submitting' });
    const order = `kash-order:${props.marketId}:${props.outcomeIndex}:${props.amountUsdc}`;
    const clientRequestId = openOrderId(order);
    startTransition(async () => {
      const result = await placeTrade({
        marketId: props.marketId,
        outcomeIndex: props.outcomeIndex,
        amount: props.amountUsdc,
        side: 'buy',
        clientRequestId,
      });
      // Until the answer is clear, the next press repeats this order.
      if (result.kind !== 'unknown') localStorage.removeItem(order);
      if (result.kind === 'unknown') {
        setState({ kind: 'unknown' });
      } else if (result.kind === 'error') {
        setState({ kind: 'error', message: `${result.code}: ${result.message}` });
      } else if (result.kind === 'awaiting_confirmation') {
        setState({
          kind: 'awaiting_confirmation',
          tradeId: result.tradeId,
          confirmationToken: result.confirmationToken,
        });
      } else {
        setState({ kind: 'placed', tradeId: result.tradeId });
      }
    });
  }

  function confirm() {
    if (state.kind !== 'awaiting_confirmation') return;
    const { tradeId, confirmationToken } = state;
    setState({ kind: 'submitting' });
    startTransition(async () => {
      const result = await confirmHighValueTrade(tradeId, confirmationToken);
      if (result.kind === 'unknown') {
        setState({ kind: 'unknown' });
      } else if (result.kind === 'error') {
        setState({ kind: 'error', message: `${result.code}: ${result.message}` });
      } else {
        setState({ kind: 'placed', tradeId: result.tradeId });
      }
    });
  }

  if (state.kind === 'placed') return <span>✓ trade {state.tradeId.slice(0, 8)}…</span>;
  if (state.kind === 'unknown') {
    return (
      <button onClick={submit} disabled={pending}>
        No clear answer. Check this same order
      </button>
    );
  }
  if (state.kind === 'error') return <span style={{ color: 'crimson' }}>✗ {state.message}</span>;
  if (state.kind === 'awaiting_confirmation') {
    return (
      <button onClick={confirm} disabled={pending}>
        Confirm high-value trade
      </button>
    );
  }
  return (
    <button onClick={submit} disabled={pending}>
      Buy {props.amountUsdc} USDC
    </button>
  );
}
