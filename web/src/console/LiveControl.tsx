import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import { MAX_PASSCODE_LENGTH } from '@console/shared';
import { Button } from '../components/Button.js';
import { Disclosure } from '../components/Disclosure.js';
import {
  LIVE_CLOSE_LABEL,
  LIVE_CLOSED_TEXT,
  LIVE_DISCLOSURE_SUMMARY,
  LIVE_ENDED_TEXT,
  LIVE_HEADING,
  LIVE_OPEN_HELP,
  LIVE_OPEN_LABEL,
  LIVE_PASSCODE_HELP,
  LIVE_PASSCODE_LABEL,
  liveErrorText,
  liveOpenText,
} from './live-copy.js';
import type { LiveSession } from './useLiveSession.js';

const HEADING_ID = 'live-heading';
const FIELD_ID = 'live-passcode';
const HELP_ID = 'live-passcode-help';
const ERROR_ID = 'live-error';

// The count makes every request a new value, so the same target can be asked for twice.
type FocusRequest = { target: 'status' | 'error' | null; count: number };

// Changes here are not announced: the run area's live region is the only one. Focus moves to
// the new status line or to the error instead, so a screen reader reads it.
export function LiveControl({ live }: { live: LiveSession }): ReactElement {
  const [passcode, setPasscode] = useState('');
  const [isDisclosureOpen, setIsDisclosureOpen] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const closeButtonFocus = useCloseButtonFocus(live.hasClosedOnItsOwn, statusRef);
  const [focusRequest, setFocusRequest] = useState<FocusRequest>({ target: null, count: 0 });
  useKeepDisclosureOpen(live, setIsDisclosureOpen);
  useEffect(() => {
    if (focusRequest.target === 'status') {
      statusRef.current?.focus();
    }
    if (focusRequest.target === 'error') {
      errorRef.current?.focus();
    }
  }, [focusRequest]);
  const requestFocus = (target: 'status' | 'error'): void => {
    setFocusRequest((previous) => ({ target, count: previous.count + 1 }));
  };
  const submitPasscode = async (): Promise<void> => {
    const enteredPasscode = passcode;
    setPasscode('');
    const isOpened = await live.openLive(enteredPasscode);
    requestFocus(isOpened ? 'status' : 'error');
  };
  const closeLive = async (): Promise<void> => {
    const isClosed = await live.closeLive();
    requestFocus(isClosed ? 'status' : 'error');
  };
  const body = (
    <LiveControlBody
      live={live}
      passcode={passcode}
      statusRef={statusRef}
      errorRef={errorRef}
      closeButtonFocus={closeButtonFocus}
      onChange={setPasscode}
      onSubmit={submitPasscode}
      onClose={closeLive}
    />
  );
  // An open live window stays expanded and cannot be folded away.
  if (live.isOpen) {
    return body;
  }
  return (
    <Disclosure
      summary={LIVE_DISCLOSURE_SUMMARY}
      isOpen={isDisclosureOpen}
      onOpenChange={setIsDisclosureOpen}
    >
      {body}
    </Disclosure>
  );
}

function useKeepDisclosureOpen(
  live: LiveSession,
  setIsDisclosureOpen: (isOpen: boolean) => void,
): void {
  const wasOpen = useRef(live.isOpen);
  useEffect(() => {
    if (live.isOpen || live.hasClosedOnItsOwn || (wasOpen.current && !live.isOpen)) {
      setIsDisclosureOpen(true);
    }
    wasOpen.current = live.isOpen;
  }, [live.isOpen, live.hasClosedOnItsOwn, setIsDisclosureOpen]);
}

type LiveControlBodyProps = {
  live: LiveSession;
  passcode: string;
  statusRef: RefObject<HTMLParagraphElement | null>;
  errorRef: RefObject<HTMLParagraphElement | null>;
  closeButtonFocus: (hasFocus: boolean) => void;
  onChange: (passcode: string) => void;
  onSubmit: () => Promise<void>;
  onClose: () => Promise<void>;
};

function LiveControlBody({
  live,
  passcode,
  statusRef,
  errorRef,
  closeButtonFocus,
  onChange,
  onSubmit,
  onClose,
}: LiveControlBodyProps): ReactElement {
  return (
    <section className="live-control stack" aria-labelledby={HEADING_ID}>
      <h3 id={HEADING_ID}>{LIVE_HEADING}</h3>
      {live.isOpen ? (
        <OpenView
          live={live}
          statusRef={statusRef}
          onClose={onClose}
          onCloseFocus={closeButtonFocus}
        />
      ) : (
        <ClosedView
          live={live}
          passcode={passcode}
          statusRef={statusRef}
          errorRef={errorRef}
          onChange={onChange}
          onSubmit={onSubmit}
        />
      )}
      {live.isOpen ? <LiveError live={live} errorRef={errorRef} /> : null}
    </section>
  );
}

// The Close button leaves the page when the window ends on its own. If it had focus, focus
// moves to the new status line instead of dropping to the page.
function useCloseButtonFocus(
  hasClosedOnItsOwn: boolean,
  statusRef: RefObject<HTMLParagraphElement | null>,
): (hasFocus: boolean) => void {
  const hadFocus = useRef(false);
  useEffect(() => {
    if (hasClosedOnItsOwn && hadFocus.current) {
      hadFocus.current = false;
      statusRef.current?.focus();
    }
  }, [hasClosedOnItsOwn, statusRef]);
  return (hasFocus) => {
    hadFocus.current = hasFocus;
  };
}

function OpenView({
  live,
  statusRef,
  onClose,
  onCloseFocus,
}: {
  live: LiveSession;
  statusRef: RefObject<HTMLParagraphElement | null>;
  onClose: () => Promise<void>;
  onCloseFocus: (hasFocus: boolean) => void;
}): ReactElement {
  return (
    <>
      <p ref={statusRef} tabIndex={-1}>
        {liveOpenText(live.secondsLeft)}
      </p>
      <p className="muted">{LIVE_OPEN_HELP}</p>
      <div onFocus={() => onCloseFocus(true)} onBlur={() => onCloseFocus(false)}>
        <Button
          variant="secondary"
          disabled={live.isSubmitting}
          onClick={() => {
            void onClose();
          }}
        >
          {LIVE_CLOSE_LABEL}
        </Button>
      </div>
    </>
  );
}

type ClosedViewProps = {
  live: LiveSession;
  passcode: string;
  statusRef: RefObject<HTMLParagraphElement | null>;
  errorRef: RefObject<HTMLParagraphElement | null>;
  onChange: (passcode: string) => void;
  onSubmit: () => Promise<void>;
};

function ClosedView({
  live,
  passcode,
  statusRef,
  errorRef,
  onChange,
  onSubmit,
}: ClosedViewProps): ReactElement {
  const canSubmit = passcode.length > 0 && !live.isSubmitting;
  const submit = (formEvent?: FormEvent): void => {
    formEvent?.preventDefault();
    if (canSubmit) {
      void onSubmit();
    }
  };
  return (
    <>
      <p ref={statusRef} tabIndex={-1}>
        {live.hasClosedOnItsOwn ? LIVE_ENDED_TEXT : LIVE_CLOSED_TEXT}
      </p>
      <form className="stack" onSubmit={submit}>
        <label className="text-field" htmlFor={FIELD_ID}>
          <span>{LIVE_PASSCODE_LABEL}</span>
          <input
            id={FIELD_ID}
            type="password"
            autoComplete="off"
            maxLength={MAX_PASSCODE_LENGTH}
            value={passcode}
            disabled={live.isSubmitting}
            aria-describedby={live.error === null ? HELP_ID : `${HELP_ID} ${ERROR_ID}`}
            aria-invalid={live.error !== null}
            onChange={(changeEvent) => onChange(changeEvent.target.value)}
          />
        </label>
        <p id={HELP_ID} className="muted">
          {LIVE_PASSCODE_HELP}
        </p>
        <LiveError live={live} errorRef={errorRef} />
        <div>
          <Button variant="secondary" disabled={!canSubmit} onClick={() => submit()}>
            {LIVE_OPEN_LABEL}
          </Button>
        </div>
      </form>
    </>
  );
}

function LiveError({
  live,
  errorRef,
}: {
  live: LiveSession;
  errorRef: RefObject<HTMLParagraphElement | null>;
}): ReactElement | null {
  if (live.error === null) {
    return null;
  }
  return (
    <p id={ERROR_ID} className="approval-error" tabIndex={-1} ref={errorRef}>
      {liveErrorText(live.error)}
    </p>
  );
}
