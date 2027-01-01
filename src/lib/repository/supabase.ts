import { SupabaseClient } from "@supabase/supabase-js";
import { Row } from "@/lib/repository/mapping";
import { Backend } from "@/lib/repository/sync";

// The server returns at most this many rows at a time.
const PAGE = 1000;

export function supabaseBackend(client: SupabaseClient): Backend {
  const check = <T>(result: { data: T; error: { message: string } | null }): T => {
    if (result.error) throw new Error(result.error.message);
    return result.data;
  };
  return {
    async select(table, column, value, order) {
      const all: Row[] = [];
      for (;;) {
        let query = client.from(table).select("*").eq(column, value);
        for (const o of order) query = query.order(o);
        const page = check(await query.range(all.length, all.length + PAGE - 1)) as Row[];
        all.push(...page);
        if (page.length < PAGE) return all;
      }
    },
    async insert(table, rows) {
      check(await client.from(table).insert(rows));
    },
    async update(table, key, patch) {
      return check(await client.from(table).update(patch).match(key).select()) as Row[];
    },
    async remove(table, key) {
      return (check(await client.from(table).delete().match(key).select()) as Row[]).length;
    },
    async rpc(name, args) {
      return check(await client.rpc(name, args));
    },
    subscribe(accountId, changed) {
      // The notices carry only which row changed, so everything is read again.
      const channel = client.channel(`account:${accountId}`, { config: { private: true } });
      void client.realtime.setAuth().then(() =>
        channel
          .on("broadcast", { event: "change" }, changed)
          // Also after a reconnect, when notices may have been missed.
          .subscribe((state) => state === "SUBSCRIBED" && changed())
      );
      return () => void client.removeChannel(channel);
    },
  };
}
