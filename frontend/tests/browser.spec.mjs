import { expect, test } from '@playwright/test'

for (const name of ['diary-interactions', 'diary-details', 'homepage-offline'])
  test(name, async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`tests/${name}.html`)
    await page.getByRole('button', { name: 'Run regression checks' }).click()
    const results = page.locator('#results')
    await expect(results).toContainText(/All checks complete|Finished|FAIL/, {
      timeout: 25_000,
    })
    await expect(results).not.toContainText('FAIL')
    expect(errors).toEqual([])
  })
