type BudgetClient = {
  rpc(name: "reserve_garden_ai", args: { p_user: string; p_free_question: boolean }):
    PromiseLike<{ data: unknown; error: unknown }>;
};

export async function checkGardenAiBudget(
  client: BudgetClient,
  userId: string,
  corsHeaders: Record<string, string>,
  freeQuestion = false,
): Promise<Response | null> {
  const { data, error } = await client.rpc("reserve_garden_ai", {
    p_user: userId,
    p_free_question: freeQuestion,
  });
  if (!error && data === "ok") return null;
  const headers = { ...corsHeaders, "Content-Type": "application/json" };
  if (!error && data === "free") {
    return Response.json({
      error: "free_limit_reached",
      message: "Du har använt dina tre gratisfrågor i dag.",
    }, { status: 429, headers });
  }
  if (!error && data === "daily") {
    return Response.json({
      error: "daily_limit_reached",
      message: "Du har använt dagens AI-frågor. Gro svarar igen i morgon.",
    }, { status: 429, headers });
  }
  if (!error && (data === "global" || data === "burst")) {
    return Response.json({ error: "AI-tjänsten har nått sin kapacitetsgräns. Försök igen senare." }, {
      status: 429, headers,
    });
  }
  return Response.json({ error: "AI-tjänstens kapacitet kunde inte kontrolleras." }, { status: 503, headers });
}
