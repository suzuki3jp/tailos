export function GET() {
  return Response.json(
    { status: "ok", service: "tailos-web" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
