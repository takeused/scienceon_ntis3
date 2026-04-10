import type { Env } from "../_lib/env";
import { jsonResponse } from "../_lib/http";

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  return jsonResponse({
    status: "ok",
    service: "scienceon-ntis3",
    timestamp: new Date().toISOString(),
    config: {
      scienceon: Boolean(env.SCIENCEON_CLIENT_ID && env.SCIENCEON_API_KEY && env.SCIENCEON_MAC_ADDRESS),
      scienceonManualToken: Boolean(env.SCIENCEON_ACCESS_TOKEN),
      ntis: Boolean(env.NTIS_API_KEY),
    },
  });
};
