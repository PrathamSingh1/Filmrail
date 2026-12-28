import { randomBytes } from "node:crypto";
import { Router, type Request, type RequestHandler } from "express";
import { db } from "../lib/db.js";
import {
  connectedAccounts,
  inspectAccount,
  provider,
  type Provider,
} from "../service/accounts.js";

type Session = {
  id: string;
  email: string;
  connected: Provider[];
  preferred: Provider;
  controller: AbortController;
  expires: number;
};
declare global {
  namespace Express {
    interface Locals {
      account: Session;
    }
  }
}
const sessions = new Map<string, Session>();
const lifetime = 12 * 3600 * 1000;
const options = { httpOnly: true, sameSite: "strict" as const, path: "/" };
function token(req: Request) {
  return (
    req.headers.cookie?.match(
      /(?:^|;\s*)filmrail=([a-f0-9]{64})(?:;|$)/,
    )?.[1] ?? ""
  );
}
function revoke(id: string) {
  sessions.get(id)?.controller.abort();
  sessions.delete(id);
}
function current(req: Request) {
  const id = token(req);
  const session = sessions.get(id);
  if (session && session.expires > Date.now()) return session;
  revoke(id);
}
function profile({ id, email, connected, preferred }: Session) {
  return { id, email, connected, preferred };
}
export const requireAccount: RequestHandler = (req, res, next) => {
  const session = current(req);
  if (!session)
    return res
      .status(401)
      .json({ error: "Connect a signed-in account first." });
  res.locals.account = session;
  next();
};
export const account = Router();
account.get("/account", async (req, res) => {
  const session = current(req);
  const accounts = await connectedAccounts();
  if (session) {
    session.connected = accounts
      .filter((a) => a.email === session.email)
      .map((a) => a.model);
    if (!session.connected.length) revoke(token(req));
    else if (!session.connected.includes(session.preferred))
      session.preferred = session.connected[0];
  }
  res.json({
    accounts,
    session: session?.connected.length ? profile(session) : null,
  });
});
account.post("/login", async (req, res) => {
  const model = provider.parse(req.body?.model);
  const accounts = await connectedAccounts();
  const email = accounts.find((a) => a.model === model)?.email;
  if (!email || email !== req.body?.email)
    return res
      .status(409)
      .json({ error: "The signed-in account changed. Refresh and try again." });
  const { id } = await db.account.upsert({
    where: { email },
    create: { email },
    update: {},
    select: { id: true },
  });
  const connected = accounts
    .filter((a) => a.email === email)
    .map((a) => a.model);
  const session = {
    id,
    email,
    preferred: model,
    connected,
    controller: new AbortController(),
    expires: Date.now() + lifetime,
  };
  revoke(token(req));
  const sid = randomBytes(32).toString("hex");
  sessions.set(sid, session);
  setTimeout(() => revoke(sid), lifetime).unref();
  res
    .cookie("filmrail", sid, { ...options, maxAge: lifetime })
    .json(profile(session));
});
account.post("/logout", (req, res) => {
  revoke(token(req));
  res.clearCookie("filmrail", options).json(null);
});
export async function isConnected(account: Session, model: Provider) {
  return (
    account.connected.includes(model) &&
    (await inspectAccount(model)).email === account.email
  );
}
