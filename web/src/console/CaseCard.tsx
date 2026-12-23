import { findCharge, formatCents, getScenario, hasScenario, SCENARIOS } from '@console/shared';
import type { ReactElement, RefObject } from 'react';
import { Button } from '../components/Button.js';
import { Select } from '../components/Select.js';
import { formatDaysAgo } from '../state/days-ago.js';
import type { RunUiState } from '../state/run-state.js';
import { SCENARIO_LOCKED, scenarioDescription } from './labels.js';

type CaseCardProps = {
  scenarioId: string;
  isLocked: boolean;
  state: RunUiState;
  isPrimaryDisabled: boolean;
  primaryRef: RefObject<HTMLButtonElement | null>;
  onSelect: (scenarioId: string) => void;
  onPrimary: () => void;
};

export function CaseCard(props: CaseCardProps): ReactElement | null {
  if (!hasScenario(props.scenarioId)) {
    return null;
  }
  return (
    <div className="stack">
      <ScenarioPicker
        scenarioId={props.scenarioId}
        isLocked={props.isLocked}
        onSelect={props.onSelect}
      />
      <ChargeDetails scenarioId={props.scenarioId} />
      <Button
        variant={primaryVariant(props.state)}
        onClick={props.onPrimary}
        disabled={props.isPrimaryDisabled}
        focusRef={props.primaryRef}
      >
        {primaryLabel(props.state)}
      </Button>
    </div>
  );
}

function ScenarioPicker(props: {
  scenarioId: string;
  isLocked: boolean;
  onSelect: (scenarioId: string) => void;
}): ReactElement {
  return (
    <div className="stack">
      <Select
        id="scenario-field"
        label="Scenario"
        value={props.scenarioId}
        options={SCENARIOS.map((item) => ({ value: item.scenarioId, label: item.title }))}
        onChange={props.onSelect}
        disabled={props.isLocked}
        describedBy="scenario-help"
      />
      <p id="scenario-help" className="muted">
        {scenarioDescription(props.scenarioId)}
      </p>
      {props.isLocked ? <p>{SCENARIO_LOCKED}</p> : null}
    </div>
  );
}

function ChargeDetails({ scenarioId }: { scenarioId: string }): ReactElement | null {
  const charge = findCharge(getScenario(scenarioId).chargeId);
  if (charge === undefined) {
    return null;
  }
  return (
    <div className="stack">
      <p className="charge-line">
        <span>{formatCents(charge.totalCents)}</span>
        <span>{`charge, ${formatDaysAgo(charge.chargedAt)}`}</span>
      </p>
      <blockquote>{charge.customerMessage}</blockquote>
      <p className="charge-id muted">{`Charge ID: ${charge.chargeId}`}</p>
      {charge.chargeNote.length > 0 ? (
        <p className="charge-note">Charge note: {charge.chargeNote}</p>
      ) : null}
    </div>
  );
}

function primaryLabel(state: RunUiState): string {
  if (state === 'thinking' || state === 'streaming' || state === 'awaiting_approval') {
    return 'Stop';
  }
  if (state === 'interrupted' || state === 'error') {
    return 'Retry';
  }
  if (state === 'done') {
    return 'Run again';
  }
  return 'Run';
}

function primaryVariant(state: RunUiState): 'primary' | 'danger' {
  if (state === 'thinking' || state === 'streaming' || state === 'awaiting_approval') {
    return 'danger';
  }
  return 'primary';
}
