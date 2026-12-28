import { fail, guard, readJson } from "../guard";

// The username goes into a locket.cam URL, the uid into an API payload: allow nothing else.
export const isUsername = (v: string) => /^(?!\.+$)[A-Za-z0-9_.]{1,30}$/.test(v);
export const isUid = (v: string) => /^[A-Za-z0-9]{20,128}$/.test(v);

export const friendsRoutes = {
  "/api/friends": {
    GET: guard(async (_req, client) => {
      const [friends, requests] = await Promise.all([client.friends.getAllFriends(), client.friends.getFriendRequests()]);
      // Firestore can list a user under friends while the invite is still pending.
      const pending = new Set([...requests.incoming, ...requests.outgoing].map((p) => p.uid));
      return Response.json({ friends: friends.filter((f) => !pending.has(f.uid)), ...requests });
    }),
    POST: guard(async (req, client) => {
      const body = await readJson(req);
      const actions = {
        add: [isUsername, (v: string) => client.friends.sendRequestByUsername(v)],
        request: [isUid, (v: string) => client.friends.sendRequest(v)],
        accept: [isUid, (v: string) => client.friends.acceptRequest(v)],
        remove: [isUid, (v: string) => client.friends.remove(v)],
        block: [isUid, (v: string) => client.friends.block(v)],
        unblock: [isUid, (v: string) => client.friends.unblock(v)],
      } as const;
      const action = body?.action ?? "";
      if (!body?.value || !Object.hasOwn(actions, action)) return fail(400, "Yêu cầu không hợp lệ");
      const [valid, act] = actions[action as keyof typeof actions];
      if (!valid(body.value)) return fail(400, "Người dùng không hợp lệ");
      await act(body.value);
      return Response.json({ ok: true });
    }),
  },
  "/api/friends/lookup": {
    GET: guard(async (req, client) => {
      const username = new URL(req.url).searchParams.get("username") ?? "";
      if (!isUsername(username)) return fail(400, "Username không hợp lệ");
      const token = await client.friends.resolveInviteTokenFromUsername(username);
      const found = token ? await client.friends.fetchUserByInviteToken(token) : null;
      const user = found?.user ?? found;
      return user?.uid ? Response.json(user) : fail(404, "Không tìm thấy người dùng");
    }),
  },
  // Not in locket.js: hidden friends are a flag on the friend documents, flipped by toggleFriendHidden.
  "/api/friends/hidden": {
    GET: guard(async (_req, client) => {
      const token = await client.session.getValidToken();
      const res = await fetch(`https://firestore.googleapis.com/v1/projects/locket-4252a/databases/(default)/documents/users/${client.session.uid}/friends?pageSize=300`, { headers: { authorization: `Bearer ${token}` } });
      if (!res.ok) return fail(502, `Không đọc được dữ liệu từ Locket (${res.status})`);
      const { documents = [] } = (await res.json()) as { documents?: { name: string; fields?: { hidden?: { booleanValue?: boolean } } }[] };
      return Response.json(documents.filter((d) => d.fields?.hidden?.booleanValue).map((d) => d.name.split("/").pop()));
    }),
    POST: guard(async (req, client) => {
      const uid = (await readJson(req))?.uid ?? "";
      if (!isUid(uid)) return fail(400, "Người dùng không hợp lệ");
      await client.postApi("toggleFriendHidden", { user_uid: uid });
      return Response.json({ ok: true });
    }),
  },
  "/api/friends/groups": {
    GET: guard(async (_req, client) => Response.json((await client.friends.getGroupsAndFriends()) ?? {})),
  },
  // ponytail: no phone contacts are sent (their shape is undocumented); add an input once it is known.
  "/api/friends/suggestions": {
    GET: guard(async (_req, client) => Response.json((await client.friends.suggestFriends()) ?? {})),
  },
};
