import { clientId } from "@/lib/coach";
export async function POST(req: Request) {
  const body = await req.json();
  const uri = body.redirect_uris?.[0];
  const id = typeof uri === "string" && clientId(uri);
  if (!id) return Response.json({ error: "invalid_redirect_uri" }, { status: 400 });
  return Response.json(
    { client_id: id, redirect_uris: [uri], grant_types: ["authorization_code"], response_types: ["code"], token_endpoint_auth_method: "none" },
    { status: 201 },
  );
}
