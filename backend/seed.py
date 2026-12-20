"""Fill MongoDB with the same sample data the PrimaOps preview shows.

Run:  python seed.py
Running it again wipes PrimaOps' collections and loads the sample data fresh.
"""
import asyncio

import config
from db import client, db
from seeding import seed


async def run():
    await client.admin.command("ping")
    counts = await seed(db)
    print(f"Seeded database '{config.DB_NAME}' at {config.MONGO_URI}")
    for name, n in counts.items():
        print(f"  {name}: {n}")


if __name__ == "__main__":
    asyncio.run(run())
