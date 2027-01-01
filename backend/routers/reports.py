"""routers/reports.py — Reporting endpoints."""
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, Query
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


@router.get("/sales-by-day")
async def sales_by_day(
    end_date: date,
    days: int = Query(default=7, ge=1, le=90),
    db: AsyncSession = Depends(get_db),
):
    """Bill totals for each of the `days` days up to and including end_date; quiet days are zero."""
    start_date = end_date - timedelta(days=days - 1)
    bill_day = func.date(models.SalesBill.bill_date)
    result = await db.execute(
        select(bill_day, func.sum(models.SalesBill.grand_total), func.count(models.SalesBill.id))
        .where(
            models.SalesBill.is_deleted == False,
            models.SalesBill.bill_date >= datetime.combine(start_date, time.min),
            models.SalesBill.bill_date <= datetime.combine(end_date, time.max),
        )
        .group_by(bill_day)
    )
    totals = {day: (float(total or 0), count) for day, total, count in result.all()}
    return [
        {"date": day, "total": round(totals.get(day, (0, 0))[0], 2), "bills": totals.get(day, (0, 0))[1]}
        for day in (start_date + timedelta(days=offset) for offset in range(days))
    ]
