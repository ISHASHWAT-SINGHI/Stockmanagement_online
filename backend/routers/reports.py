"""routers/reports.py — Reporting endpoints (stub for Phase 2 Task 5)."""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func

import models
from database import get_db
from security import get_current_user

router = APIRouter(prefix="/api/v1/reports", tags=["reports"], dependencies=[Depends(get_current_user)])


@router.get("/summary")
async def dashboard_summary(db: AsyncSession = Depends(get_db)):
    """Quick stats for the dashboard."""

    def count_active(model, *conditions):
        return select(func.count(model.id)).where(model.is_deleted == False, *conditions).scalar_subquery()

    row = (
        await db.execute(
            select(
                count_active(models.Product, models.Product.is_archived == False).label("products"),
                count_active(models.Customer).label("customers"),
                count_active(models.Supplier).label("suppliers"),
                count_active(models.SalesBill).label("sales"),
                count_active(models.PurchaseInvoice).label("purchases"),
                select(func.coalesce(func.sum(models.SalesBill.grand_total), 0))
                .where(models.SalesBill.is_deleted == False)
                .scalar_subquery()
                .label("total_revenue"),
            )
        )
    ).one()
    return dict(row._mapping)
