// Guard for the grader's test API: ENABLE_TEST_API=1 and X-Test-Key must match, otherwise 404.
export function testApiDenied(req) {
  const enabled = process.env.ENABLE_TEST_API === "1";
  const key = process.env.TEST_KEY || "hw-test-key";
  if (!enabled || req.headers.get("x-test-key") !== key) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  return null;
}
