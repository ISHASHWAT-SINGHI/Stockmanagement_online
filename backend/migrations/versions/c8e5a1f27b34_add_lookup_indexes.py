"""Add indexes on foreign keys and date columns used by lists and ledgers

Revision ID: c8e5a1f27b34
Revises: 9b7f6c4d2e10
Create Date: 2027-01-01 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = "c8e5a1f27b34"
down_revision: Union[str, Sequence[str], None] = "9b7f6c4d2e10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEXED_COLUMNS = [
    ("barcodes", "product_id"),
    ("purchase_invoices", "supplier_id"),
    ("purchase_invoices", "invoice_date"),
    ("purchase_items", "invoice_id"),
    ("purchase_items", "product_id"),
    ("stock_batches", "product_id"),
    ("stock_batches", "purchase_invoice_id"),
    ("sales_bills", "customer_id"),
    ("sales_bills", "bill_date"),
    ("sales_items", "bill_id"),
    ("sales_items", "product_id"),
    ("stock_ledger", "product_id"),
    ("payment_transactions", "bill_id"),
    ("payment_transactions", "customer_id"),
    ("payment_transactions", "payment_date"),
    ("credit_notes", "bill_id"),
    ("credit_notes", "customer_id"),
    ("credit_notes", "sales_return_id"),
    ("sales_returns", "bill_id"),
    ("sales_returns", "customer_id"),
    ("sales_return_items", "sales_return_id"),
    ("sales_return_items", "sale_item_id"),
    ("supplier_stock_returns", "supplier_id"),
    ("supplier_stock_return_items", "supplier_stock_return_id"),
    ("supplier_payment_transactions", "supplier_id"),
]


def upgrade() -> None:
    for table, column in INDEXED_COLUMNS:
        # Tables created by the app's startup create_all may already have these.
        op.create_index(op.f(f"ix_{table}_{column}"), table, [column], unique=False, if_not_exists=True)


def downgrade() -> None:
    for table, column in INDEXED_COLUMNS:
        op.drop_index(op.f(f"ix_{table}_{column}"), table_name=table, if_exists=True)
