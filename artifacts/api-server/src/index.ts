import app from "./app";
import { logger } from "./lib/logger";
import { runStartupSeed } from "@workspace/db";
import { syncGiftVouchers } from "./lib/vouchers";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Start listening immediately so the deployment healthcheck can pass,
// then run migrations/seed in the background.
app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");

  runStartupSeed()
    .then(() => {
      logger.info("Startup seed completed");
    })
    // Gift vouchers: take in the sheet import or any new sales waiting, once at boot.
    .then(() => syncGiftVouchers(1))
    .then((r) => { if (r && (r.imported || r.sales || r.updated)) logger.info(r, "Gift vouchers taken in"); })
    .catch((err) => {
      logger.error({ err }, "Startup seed failed, continuing");
    });
});
