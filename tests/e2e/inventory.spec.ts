import { expect, test } from '@playwright/test';

test.describe('Sai Granito Enterprise Inventory E2E', () => {
  test('Admin full workflow: login, live dashboard KPIs, Ottoman multi-lot search, WhatsApp share, Hold -> Sell Reserved, and Salesman RBAC', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByText('Sai Granito Natural Stone Exports')).toBeVisible();

    // Sign in as Admin via quick demo login button (submits real POST /api/auth/login)
    await page.getByRole('button', { name: /Admin Demo/i }).click();
    await expect(page.getByText('Stock Overview by Warehouse')).toBeVisible();
    await expect(page.getByText('Live WS Sync')).toBeVisible();

    // Verify DB-computed KPI cards (450 materials, 901 lots)
    await expect(page.getByText('Total Materials')).toBeVisible();
    await expect(page.getByText('450', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('901', { exact: true }).first()).toBeVisible();

    // Verify all 12 sidebar links visible for Admin
    for (const label of [
      'Dashboard',
      'Materials',
      'Lots & Slabs',
      'Stock In',
      'Stock Out',
      'Hold / Reserved',
      'Sold Stock',
      'Warehouses',
      'Activity History',
      'Reports & Analytics',
      'User Management',
      'Settings',
    ]) {
      await expect(page.getByRole('link', { name: label })).toBeVisible();
    }

    // Navigate to Materials and search "Ottoman"
    await page.getByRole('link', { name: 'Materials' }).click();
    await page.getByLabel('Search materials or lot numbers').fill('Ottoman');

    // Should immediately display Ottoman Marble AND its individual lots OTT-001, OTT-002, OTT-003
    await expect(page.getByRole('button', { name: 'Ottoman Marble', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'OTT-001', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'OTT-002', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'OTT-003', exact: true })).toBeVisible();

    // Open Ottoman Marble Material Details & test WhatsApp share preview
    await page.getByRole('button', { name: 'Ottoman Marble', exact: true }).click();
    await expect(page.getByText('Lots & Slab Specifications (3)')).toBeVisible();

    await page.getByRole('button', { name: /Share on WhatsApp/i }).click();
    await expect(page.getByText(/Share on WhatsApp — Ottoman Marble/i)).toBeVisible();
    await expect(page.locator('textarea')).toContainText('*OTT-001*: 18mm Polished');
    await page.getByRole('button', { name: 'Close' }).click();

    // Hold 25.5 sq. ft. on OTT-001 (fractional quantity test!)
    const ottRow = page.locator('tr', { hasText: 'OTT-001' });
    await ottRow.getByRole('button', { name: 'Hold' }).click();
    await page.locator('#stock-qty').fill('25.5');
    await page.locator('#stock-customer').fill('Playwright Luxury Villas');
    await page.getByRole('button', { name: 'Confirm Stock Action' }).click();
    await expect(page.getByText('Stock updated successfully')).toBeVisible();

    // Verify OTT-001 Available decreased from 1,200 to 1,174.5 and Held increased to 25.5
    await expect(ottRow).toContainText('1,174.5 sq. ft.');
    await expect(ottRow).toContainText('25.5 sq. ft.');

    // Go to Hold / Reserved and convert that hold to final sale (SELL_RESERVED)
    await page.getByRole('link', { name: 'Hold / Reserved' }).click();
    const holdRow = page.locator('tr', { hasText: 'Playwright Luxury Villas' });
    await expect(holdRow).toBeVisible();
    await holdRow.getByRole('button', { name: 'Sell Reserved' }).click();
    await page.locator('#stock-qty').fill('25.5');
    await page.getByRole('button', { name: 'Confirm Stock Action' }).click();
    await expect(page.getByText('Stock updated successfully')).toBeVisible();

    // Verify on OTT-001 Lot Detail that Available stayed 1,174.5 (did NOT decrease again!)
    await page.getByRole('link', { name: 'Lots & Slabs' }).click();
    await page.getByLabel('Search lots').fill('OTT-001');
    const lotsOttRow = page.locator('tr', { hasText: 'OTT-001' });
    await expect(lotsOttRow).toContainText('1,174.5 sq. ft.');
    await expect(lotsOttRow).toContainText('0 sq. ft.');
    await expect(lotsOttRow).toContainText('175.5 sq. ft.');

    // Sign out and verify Salesman RBAC restrictions
    await page.getByRole('button', { name: /Vikram Rathore/i }).click();
    await page.getByRole('menuitem', { name: 'Sign Out' }).click();
    await expect(page.getByRole('button', { name: /Salesman Demo/i })).toBeVisible();

    await page.getByRole('button', { name: /Salesman Demo/i }).click();
    await expect(page.getByRole('link', { name: 'Materials' })).toBeVisible();

    // Restricted pages MUST be hidden from Salesman sidebar
    await expect(page.getByRole('link', { name: 'Stock In' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Reports & Analytics' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'User Management' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);

    // Direct navigation to restricted route redirects cleanly to /
    await page.goto('/users');
    await expect(page).toHaveURL(/\/$/);
  });

  test('All 12 Admin routes, mobile layout, Global Search Ctrl+K, and Stock In work cleanly with zero console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/login');
    await page.getByRole('button', { name: /Admin Demo/i }).click();
    await expect(page.getByText('Stock Overview by Warehouse')).toBeVisible();

    // Global Search Ctrl+K
    await page.keyboard.press('Control+k');
    const searchDialog = page.getByRole('dialog');
    await expect(searchDialog.getByPlaceholder(/Search material, SKU, lot number/i)).toBeVisible();
    await searchDialog.getByPlaceholder(/Search material, SKU, lot number/i).fill('Ottoman');
    await expect(searchDialog.getByText('OTT-001', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    // Visit remaining Admin routes
    for (const [link, heading] of [
      ['Stock In', 'Stock In & Bulk Import'],
      ['Stock Out', 'Stock Out & Dispatch'],
      ['Sold Stock', 'Sold Stock Ledger'],
      ['Warehouses', 'Warehouses & Yard Map'],
      ['Activity History', 'Activity History'],
      ['Reports & Analytics', 'Reports & Analytics'],
      ['User Management', 'User Management'],
      ['Settings', 'System Settings'],
    ] as const) {
      await page.getByRole('link', { name: link }).click();
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    }

    // Mobile responsive drawer check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    await page.getByRole('button', { name: 'Close navigation' }).click();

    expect(errors).toEqual([]);
  });
});
