import xsenv from "@sap/xsenv";
import xssec from "@sap/xssec";

let uaa;

function loadUaa() {
  if (uaa) {
    return uaa;
  }
  const services = xsenv.getServices({ uaa: { tag: "xsuaa" } });
  uaa = services.uaa;
  return uaa;
}

export function requireAuth(requiredScope) {
  return (req, res, next) => {
    if (!requiredScope) {
      return next();
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Missing or invalid Authorization header" });
    }

    const token = authHeader.slice(7);
    const service = loadUaa();
    if (!service) {
      return res.status(500).json({ error: "XSUAA service is not bound" });
    }

    xssec.createSecurityContext(token, service.credentials, (err, securityContext) => {
      if (err) {
        return res.status(401).json({ error: err.message });
      }
      if (requiredScope && !securityContext.checkScope(requiredScope)) {
        return res.status(403).json({ error: "Insufficient scope" });
      }
      req.authInfo = securityContext;
      next();
    });
  };
}
