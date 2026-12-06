import { expect, test } from '@playwright/test';
import { deleteTestClass } from './cleanup';

let createdClassId: string | null = null;

test.afterAll(async () => {
    if (createdClassId) await deleteTestClass(createdClassId);
});

test('creates an open sample session that reviewers can join', async ({ browser, page }) => {
    await page.goto('/#/instructor');
    await expect(page.getByRole('heading', { name: 'Instructor sign in' })).toBeVisible();
    await page.waitForFunction(() => '__devSignIn' in window);
    await page.evaluate(() => (window as unknown as { __devSignIn: (email: string) => Promise<void> }).__devSignIn('rmaple@neumont.edu'));
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();

    await page.getByRole('button', { name: 'Create sample session' }).click();
    await expect(page.getByRole('heading', { name: /^Sample presentations / })).toBeVisible();
    const originalTitle = await page.getByRole('heading', { name: /^Sample presentations / }).textContent();
    expect(originalTitle).toBeTruthy();

    const sessionId = page.url().match(/\/session\/([^/]+)\/join$/)?.[1];
    expect(sessionId).toBeTruthy();
    const sessionResponse = await fetch(
        `http://127.0.0.1:8081/v1/projects/demo-presentation-review/databases/(default)/documents/sessions/${sessionId}`
    );
    expect(sessionResponse.ok).toBeTruthy();
    const session = await sessionResponse.json();
    createdClassId = session.fields.classId.stringValue;
    expect(session.fields.state.stringValue).toBe('open');

    const joinLink = await page.getByLabel('Link').inputValue();
    const reviewerContext = await browser.newContext({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });
    const reviewerPage = await reviewerContext.newPage();
    await reviewerPage.goto(joinLink);
    await expect(reviewerPage.getByRole('heading', { name: /^Sample presentations / })).toBeVisible();
    await expect(reviewerPage.locator('html')).toHaveAttribute('data-theme', 'dark');
    const lightModeToggle = reviewerPage.getByRole('button', { name: 'Switch to light mode' });
    await expect(lightModeToggle).toHaveCSS('border-radius', '50%');
    await expect(lightModeToggle).toHaveCSS('width', '44px');
    await expect(lightModeToggle.locator('svg')).toHaveAttribute('data-icon', 'sun');
    await lightModeToggle.click();
    await expect(reviewerPage.locator('html')).toHaveAttribute('data-theme', 'light');
    await reviewerPage.getByRole('button', { name: 'Start review' }).click();
    await expect(reviewerPage.locator('.review-intro')).toBeVisible();
    await expect(reviewerPage.getByRole('button', { name: 'Review Avery Stone — Garden Planner' })).toBeVisible();
    const darkModeToggle = reviewerPage.getByRole('button', { name: 'Switch to dark mode' });
    await expect(darkModeToggle).toBeVisible();
    await expect(darkModeToggle.locator('svg')).toHaveAttribute('data-icon', 'moon');
    await expect(reviewerPage.getByRole('img', { name: 'Neumont University' })).toBeVisible();
    await expect(reviewerPage.getByText('Presentation Review', { exact: true })).toHaveCount(0);
    const listOverflow = await reviewerPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(listOverflow).toBeLessThanOrEqual(0);
    await reviewerContext.close();

    await page.goto('/#/instructor');
    let sessionRow = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: originalTitle! }) });
    await sessionRow.getByRole('link', { name: 'Edit' }).click();
    const updatedTitle = `${originalTitle} edited`;
    await page.getByLabel('Title', { exact: true }).fill(updatedTitle);
    await page.getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();

    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Sessions' }).click();
    sessionRow = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: updatedTitle }) });
    await sessionRow.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(sessionRow.getByRole('heading', { name: `Delete ${updatedTitle}?` })).toBeVisible();
    await sessionRow.getByLabel(`Type ${updatedTitle} to confirm`).fill(updatedTitle);
    await sessionRow.getByRole('button', { name: 'Delete session' }).click();
    await expect(sessionRow).toHaveCount(0);
});
