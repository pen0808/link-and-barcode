


const { PrismaClient: SQLitePrismaClient } = require("../generated/sqlite-client");
const { PrismaClient: PostgresPrismaClient } = require("@prisma/client");

const sqlite = new SQLitePrismaClient();
const postgres = new PostgresPrismaClient();

async function migrateData() {
  try {
    console.log("Connecting to both databases...");

    await sqlite.$connect();
    await postgres.$connect();

    console.log("Reading existing SQLite records...");

    const links = await sqlite.link.findMany();
    const qrCodes = await sqlite.qRCode.findMany();
    const clicks = await sqlite.click.findMany();

    console.log(`Found ${links.length} links.`);
    console.log(`Found ${qrCodes.length} QR codes.`);
    console.log(`Found ${clicks.length} click records.`);

    console.log("Transferring links...");

    for (const link of links) {
      await postgres.link.upsert({
        where: { id: link.id },
        update: {},
        create: {
          id: link.id,
          ownerId: link.ownerId ?? null,
          code: link.code,
          originalUrl: link.originalUrl,
          title: link.title,
          isActive: link.isActive,
          expiresAt: link.expiresAt,
          createdAt: link.createdAt,
          updatedAt: link.updatedAt,
        },
      });
    }

    console.log("Transferring QR codes...");

    for (const qr of qrCodes) {
      await postgres.qRCode.upsert({
        where: { id: qr.id },
        update: {},
        create: {
          id: qr.id,
          linkId: qr.linkId,
          foreground: qr.foreground,
          background: qr.background,
          createdAt: qr.createdAt,
        },
      });
    }

    console.log("Transferring click analytics...");

    for (const click of clicks) {
      await postgres.click.upsert({
        where: { id: click.id },
        update: {},
        create: {
          id: click.id,
          linkId: click.linkId,
          clickedAt: click.clickedAt,
          referrer: click.referrer,
          userAgent: click.userAgent,
          device: click.device,
          country: click.country,
          source: click.source,
        },
      });
    }

    console.log("\nMigration completed successfully!");
    console.log(`Links transferred: ${links.length}`);
    console.log(`QR codes transferred: ${qrCodes.length}`);
    console.log(`Click records transferred: ${clicks.length}`);
  } catch (error) {
    console.error("Migration failed:", error);
    process.exitCode = 1;
  } finally {
    await sqlite.$disconnect();
    await postgres.$disconnect();
  }
}

migrateData();
