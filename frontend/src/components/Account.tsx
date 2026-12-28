import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  LoaderCircle,
  RefreshCw,
  Terminal,
  Sun,
} from "lucide-react";
import { Logo } from "./Sidebar";
import {
  poster,
  request,
  samples,
  type Session,
  type Provider,
} from "../lib/studio";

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
      <section className="account-panel" aria-labelledby="connect-heading">
        <div className="account-brand">
          <Logo /> Filmrail
        </div>
        <div className="account-strip" aria-hidden>
          {[1, 0, 2, 3, 4].map((i) => (
            <img key={i} src={poster(samples[i])} alt="" />
          ))}
        </div>
        <h1 id="connect-heading">Choose your editor</h1>
        <p>Use an account signed in on this computer.</p>
        <div className="account-rows">
          {state?.accounts.map((account) => {
            const codex = account.model === "Codex";
            const icon = codex ? <Terminal /> : <Sun />;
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
                  <strong>{name}</strong>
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
                  <ArrowRight />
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
        <p className="privacy-note">
          Video and audio stay here. Your editor receives instructions, matching
          skill rules and cutaway filenames when you send an edit.
        </p>
      </section>
    </main>
  );
}
