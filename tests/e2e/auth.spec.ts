import { expect, test } from '@playwright/test'

test.describe('Authentication flow', () => {
  test('unauthenticated users are redirected to login', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByTestId('login-view')).toBeVisible()
  })

  test('signing in with valid credentials reaches the dashboard', async ({ page }) => {
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()

    await expect(page).toHaveURL(/\/dashboard/)
    await expect(page.getByTestId('page-container')).toBeVisible()
  })
})
