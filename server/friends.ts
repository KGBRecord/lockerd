import { fail, guard, readJson } from "./guard";

export const friendsRoutes = {
  "/api/friends": {
    GET: guard(async (_req, client) => {
      const [friends, requests] = await Promise.all([client.friends.getAllFriends(), client.friends.getFriendRequests()]);
      return Response.json({ friends, ...requests });
    }),
    POST: guard(async (req, client) => {
      const body = await readJson(req);
      const actions = {
        add: (v: string) => client.friends.sendRequestByUsername(v),
        accept: (v: string) => client.friends.acceptRequest(v),
        remove: (v: string) => client.friends.remove(v),
      };
      if (!body?.value || !Object.hasOwn(actions, body.action ?? "")) return fail(400, "Yêu cầu không hợp lệ");
      await actions[body.action as keyof typeof actions](body.value);
      return Response.json({ ok: true });
    }),
  },
};
