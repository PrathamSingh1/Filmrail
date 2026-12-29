import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  LoaderCircle,
  RefreshCw,
  Terminal,
  Asterisk,
  BookOpen,
  HardDrive,
  X,
} from "lucide-react";
import { Logo } from "./Sidebar";
import { request, type Session, type Provider } from "../lib/studio";

type Account = {
  model: Provider;
  email?: string;
  status: "ready" | "missing" | "unavailable" | "signed-out";
};
type Status = { accounts: Account[]; session: Session | null };
function Setup({ account }: { account: Account }) {
  const [copied, setCopied] = useState(false);
  const codex = account.model === "Codex";
  if (account.status === "missing")
    return (
      <a
        href={
          codex
            ? "https://developers.openai.com/codex/cli"
            : "https://code.claude.com/docs/en/setup"
        }
        target="_blank"
        rel="noreferrer"
      >
        Install <ArrowUpRight />
      </a>
    );
  const command = codex ? "codex login" : "claude auth login";
  return (
    <button
      className="copy-command"
      title="Copy sign-in command for your terminal"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(command);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          setCopied(false);
        }
      }}
    >
      {command}
      {copied ? <Check /> : <Copy />}
    </button>
  );
}

function SetupGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="setup-link"
        onClick={() => dialog.current?.showModal()}
      >
        <BookOpen />
        Setup guide
      </button>
      <dialog
        ref={dialog}
        aria-label="Editor setup"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="dialog-content">
          <header>
            <h2>Connect an editor</h2>
            <button
              className="icon"
              title="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </header>
          <p>
            Install{" "}
            <a
              href="https://developers.openai.com/codex/cli"
              target="_blank"
              rel="noreferrer"
            >
              Codex
            </a>{" "}
            or{" "}
            <a
              href="https://code.claude.com/docs/en/setup"
              target="_blank"
              rel="noreferrer"
            >
              Claude Code
            </a>{" "}
            on the computer running Filmrail.
          </p>
          <p>
            In a terminal, run <code>codex login</code> or{" "}
            <code>claude auth login</code> and sign in with your account.
          </p>
          <p>
            Return here and choose <strong>Check again</strong>. Accounts with
            the same email share a workspace.
          </p>
        </div>
      </dialog>
    </>
  );
}

function Signal() {
  return (
    <div className="signal" aria-hidden>
      <svg viewBox="0 0 900 180" fill="none">
        <defs>
          <linearGradient id="spectrum">
            <stop stopColor="#9599ea" stopOpacity="0" />
            <stop offset=".27" stopColor="#8184cc" />
            <stop offset=".43" stopColor="#dbdfff" />
            <stop offset=".57" stopColor="#d8d8ff" />
            <stop offset=".73" stopColor="#918ade" />
            <stop offset="1" stopColor="#938cef" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g stroke="url(#spectrum)" strokeWidth=".8">
          {Array.from({ length: 36 }, (_, i) => {
            const f = i / 35;
            return (
              <path
                key={i}
                opacity={0.24 + 0.48 * f}
                d={`M0 ${106 - 28 * f} C150 ${8 + 104 * f} 219 ${218 - 215 * f} 328 ${115 - 62 * f} S487 ${140 + 60 * f} 584 ${63 + 43 * f} S718 ${145 - 156 * f} 900 ${74 + 24 * f}`}
              />
            );
          })}
        </g>
      </svg>
      <div className="signal-mark">
        <Logo />
      </div>
    </div>
  );
}

export function AccountGate({
  children,
}: {
  children: (session: Session, disconnect: () => Promise<void>) => ReactNode;
}) {
  const [state, setState] = useState<Status>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState("refresh");
  const revision = useRef(0);
  async function refresh() {
    const id = ++revision.current;
    setPending("refresh");
    setError("");
    try {
      const result = await request<Status>("/account");
      if (id === revision.current) setState(result);
    } catch (err) {
      if (id === revision.current) setError((err as Error).message);
    } finally {
      if (id === revision.current) setPending("");
    }
  }
  useEffect(() => {
    refresh();
    const recheck = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("filmrail-expired", refresh);
    return () => {
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("filmrail-expired", refresh);
    };
  }, []);
  async function connect(account: Account) {
    setError("");
    setPending(account.model);
    try {
      const session = await request<Session>("/login", {
        model: account.model,
        email: account.email,
      });
      revision.current++;
      try {
        const key = "filmrail-defaults-" + session.id;
        const saved = localStorage.getItem(key);
        if (saved)
          localStorage.setItem(
            key,
            JSON.stringify({ ...JSON.parse(saved), model: session.preferred }),
          );
      } catch {
        /* Storage may be disabled in private windows. */
      }
      setState({ accounts: state!.accounts, session });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending("");
    }
  }
  async function disconnect() {
    await request("/logout", {});
    setState(undefined);
    await refresh();
  }
  if (state?.session) return children(state.session, disconnect);
  return (
    <main className="account-screen">
      <header className="access-bar">
        <div className="account-brand">
          <Logo />
          Filmrail
        </div>
        <SetupGuide />
      </header>
      <section className="account-panel" aria-labelledby="connect-heading">
        <Signal />
        <h1 id="connect-heading">Choose your editor</h1>
        <p>Connect a signed-in account to open your workspace.</p>
        <div className="account-rows" aria-busy={!!pending}>
          {state?.accounts.map((account) => {
            const codex = account.model === "Codex";
            const icon = codex ? <Terminal /> : <Asterisk />;
            const name = codex ? "Codex" : "Claude Code";
            const label =
              account.email ??
              (account.status === "missing"
                ? "Not installed"
                : account.status === "unavailable"
                  ? "Check CLI version"
                  : "Sign in from your terminal");
            const info = (
              <>
                <span className="provider-icon">{icon}</span>
                <span className="identity">
                  <strong>
                    {name}
                    {account.email && (
                      <i className="online" aria-label="Signed in" />
                    )}
                  </strong>
                  <small title={label}>{label}</small>
                </span>
              </>
            );
            return account.status === "ready" ? (
              <button
                key={name}
                className="account-row ready"
                disabled={!!pending}
                onClick={() => connect(account)}
              >
                {info}
                {pending === account.model ? (
                  <LoaderCircle className="spin" />
                ) : (
                  <ArrowRight className="enter-editor" />
                )}
              </button>
            ) : (
              <div key={name} className="account-row">
                {info}
                <Setup account={account} />
              </div>
            );
          }) ?? (
            <div className="account-loading" role="status">
              {!pending && "Couldn’t check accounts"}
              {pending && (
                <>
                  <LoaderCircle className="spin" />
                  Checking accounts…
                </>
              )}
            </div>
          )}
        </div>
        {error && (
          <div role="alert" className="account-error">
            {error}
          </div>
        )}
        <button className="recheck" disabled={!!pending} onClick={refresh}>
          <RefreshCw className={pending === "refresh" ? "spin" : ""} />
          Check again
        </button>
      </section>
      <footer className="privacy-note">
        <HardDrive />
        <span>
          Media stays on this computer. Your editor receives edit instructions,
          matching rules and cutaway filenames.
        </span>
      </footer>
    </main>
  );
}
