// Yes/no questions and the 1/5 labels on the phone review form, through to the instructor's results.
// Emulators and the synthetic roster only; the class is deleted afterwards (by id).
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deleteTestClass } from './cleanup';

const SHOTS = process.env.E2E_SCREENSHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page: Page, name: string) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
};

const title = `Yes/no day ${Date.now().toString(36)}`;
let classId: string | null = null;
test.afterAll(async () => {
    if (classId) await deleteTestClass(classId);
});

test('software demo session: yes/no question on the phone, % yes in results', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto('/#/instructor');
    await page.waitForFunction(() => '__devSignIn' in window);
    await page.evaluate(() => (window as unknown as { __devSignIn: (e: string) => Promise<void> }).__devSignIn('rmaple@neumont.edu'));
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();

    await page.getByRole('link', { name: 'Classes' }).click();
    await page.locator('input[type=file]').first().setInputFiles(join(process.cwd(), 'e2e', 'fixtures', 'roster'));
    await page.getByRole('button', { name: 'Create class' }).click();
    await expect(page.getByRole('heading', { name: /CSC280-SA1/ })).toBeVisible();
    classId = page.url().split('/class/')[1];

    await page.getByRole('link', { name: 'New session' }).first().click();
    await page.getByLabel('Title').fill(title);
    await page.getByRole('radio', { name: /^Software demo/ }).check();
    await page.getByRole('button', { name: 'Create draft session' }).click();
    await expect(page.getByRole('heading', { name: 'Review questions: Software demo' })).toBeVisible();
    await expect(page.locator('.rubric-questions li').filter({ hasText: 'Did the demo run without crashing?' })).toContainText('Yes / No');
    await page.getByRole('button', { name: 'Open collection' }).click();
    await page.getByRole('link', { name: 'QR code & link' }).click();
    const joinLink = await page.getByLabel('Link').inputValue();

    const phone = await browser.newContext({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });
    const p = await phone.newPage();
    await p.goto(joinLink);
    await p.getByRole('button', { name: 'Start review' }).click();
    await p.getByRole('button', { name: 'Review Cam Diaz' }).click();

    // Anchors stay available on the choices without a repeated legend under each group.
    const clarity = p.getByRole('group', { name: 'Clarity and organization' });
    const lowest = clarity.locator('.choice__option--score[data-score="1"]');
    const highest = clarity.locator('.choice__option--score[data-score="5"]');
    await expect(lowest).toHaveAttribute('title', 'Needs substantial improvement');
    await expect(highest).toHaveAttribute('title', 'Excellent');
    await expect(lowest.locator('.choice__face')).toHaveCSS('background-color', 'rgb(254, 202, 202)');
    await expect(highest.locator('.choice__face')).toHaveCSS('background-color', 'rgb(187, 247, 208)');
    await expect(clarity.getByText('1 = Needs substantial improvement')).toHaveCount(0);
    await expect(clarity.getByText('5 = Excellent')).toHaveCount(0);
    const heightBeforeSelection = await clarity.evaluate((el) => el.getBoundingClientRect().height);
    await clarity.getByRole('radio', { name: /^4\b/ }).check();
    const heightAfterSelection = await clarity.evaluate((el) => el.getBoundingClientRect().height);
    expect(heightAfterSelection).toBeCloseTo(heightBeforeSelection, 1);

    for (const legend of ['Clarity and organization', 'Project quality', 'Technical depth', 'Demo', 'Delivery and engagement', 'Handling questions', 'Time management']) {
        await p.getByRole('group', { name: legend, exact: true }).getByRole('radio', { name: /^4\b/ }).check();
    }
    const yesNo = p.getByRole('group', { name: 'Did the demo run without crashing?' });
    await expect(yesNo.getByRole('radio')).toHaveCount(3);
    await expect(yesNo.locator('.choice__option--score')).toHaveCount(0);
    await p.getByRole('group', { name: 'Overall rating' }).getByRole('radio', { name: /^4 stars?:/ }).check();
    await p.getByLabel('Please provide any additional comments and feedback to the presenter').fill(
        'Clear walkthrough of the architecture.'
    );

    // The yes/no question must be answered.
    await p.getByRole('button', { name: 'Submit review' }).click();
    await expect(p.getByRole('alert').filter({ hasText: 'Did the demo run without crashing?' })).toBeVisible();
    await yesNo.getByRole('radio', { name: 'Yes' }).check();
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await shot(p, 'y1-phone-form');
    await p.getByRole('button', { name: 'Submit review' }).click();
    await expect(p.getByRole('heading', { name: 'Review submitted' })).toBeVisible();
    await phone.close();

    // Results: % yes in the table and on the presenter's page.
    await page.goto(page.url().replace(/\/join$/, '/results'));
    await page.getByRole('button', { name: 'Refresh' }).click();
    const row = page.getByRole('row', { name: /Cam Diaz/ });
    await expect(row).toContainText('100% yes');
    await row.getByRole('link').click();
    const table = page.getByRole('table', { name: 'Yes/no questions' });
    await expect(table.getByRole('row', { name: /Did the demo run without crashing/ })).toContainText('100% yes');
    await shot(page, 'y2-presenter-results');

    // Clean up through the app (afterAll covers failures).
    await page.goto(`/#/instructor/class/${classId}`);
    await page.getByLabel(/to confirm/).fill('CSC280-SA1 - Software Projects - Section A1');
    await page.getByRole('button', { name: 'Delete class' }).click();
    await expect(page.getByRole('heading', { name: 'Classes' })).toBeVisible();
    classId = null;
    await ctx.close();
});
