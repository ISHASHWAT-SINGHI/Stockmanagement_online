import asyncio
import datetime
import logging

from sqlalchemy import exists, update

import models
from database import SessionLocal

logger = logging.getLogger(__name__)

INACTIVITY_DAYS = 60


async def archive_inactive_products(db) -> int:
    """Archive products with 0 stock and no activity in the last 60 days."""
    cutoff = datetime.datetime.utcnow() - datetime.timedelta(days=INACTIVITY_DAYS)
    result = await db.execute(
        update(models.Product)
        .where(
            models.Product.current_stock == 0,
            models.Product.is_deleted == False,
            models.Product.is_archived == False,
            # A recent edit counts as activity, so unarchiving a product sticks.
            models.Product.updated_at < cutoff,
            # New products start at 0 stock and should not be auto-archived
            # until they have real inventory history and later return to 0.
            exists().where(
                models.StockBatch.product_id == models.Product.id,
                models.StockBatch.initial_quantity > 0,
            ),
            ~exists().where(
                models.StockLedger.product_id == models.Product.id,
                models.StockLedger.transaction_date >= cutoff,
            ),
        )
        .values(is_archived=True)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    return result.rowcount


async def auto_archive_products():
    """Run the archive check at startup and then once a day."""
    while True:
        try:
            async with SessionLocal() as db:
                archived_count = await archive_inactive_products(db)
            if archived_count:
                logger.info("Auto-archived %s products.", archived_count)
        except Exception as e:
            logger.error(f"Error in auto_archive_products task: {e}")

        await asyncio.sleep(86400)
