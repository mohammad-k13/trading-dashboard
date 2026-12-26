import { origin, scope } from "@/lib/coach";
export function GET(req: Request) {
  const issuer = origin(req);
  return Response.json({
    issuer,
    authorization_endpoint: issuer + "/oauth/authorize",
    token_endpoint: issuer + "/oauth/token",
    registration_endpoint: issuer + "/oauth/register",
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [scope],
    authorization_response_iss_parameter_supported: true,
  });
}
