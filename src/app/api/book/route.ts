import { allowPublic, tooMany } from "@/lib/guard";
import { readBook } from "@/lib/server/book";
import { fail, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/book — forward tests committed to OvactPaperBook: state of each run, tallies, commit/settle transactions. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "book", 20, 600))) return tooMany();
  try {
    return ok(await readBook(), 5);
  } catch (e) {
    return fail(e);
  }
}
