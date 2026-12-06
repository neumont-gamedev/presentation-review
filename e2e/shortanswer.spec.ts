// Short-answer questions: a template with them, reviews on the phone, moderation, and the
// published feedback. Emulators and the synthetic roster only; the class and template are
// deleted afterwards (by id and by a unique marker).
import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deleteTestClass, deleteTestTemplates } from './cleanup';

const SHOTS = process.env.E2E_SCREENSHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page: Page, name: string) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
};

const marker = `e2e${Date.now().toString(36)}`;
const templateName = `Short answers ${marker}`;
let classId: string | null = null;
test.afterAll(async () => {
    if (classId) await deleteTestClass(classId);
    await deleteTestTemplates(marker);
});

async function phoneReview(browser: Browser, joinLink: string, improve: string, strongest: string, i: number) {
    const phone = await browser.newContext({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });
    const p = await phone.newPage();
    await p.goto(joinLink);
    await p.getByRole('button', { name: 'Start review' }).click();
    await p.getByRole('button', { name: 'Review Cam Diaz' }).click();
    await p.getByRole('group', { name: 'Clarity and organization' }).getByRole('radio', { name: /^4\b/ }).check();
    await p.getByRole('group', { name: 'Overall rating' }).getByRole('radio', { name: /^4 stars?:/ }).check();
    await p.getByLabel('Please provide any additional comments and feedback to the presenter').fill(
        `Good structure overall, review ${i + 1}.`
    );
    if (i === 0) {
        // The always-answered short answer can't be skipped.
        await p.getByRole('button', { name: 'Submit review' }).click();
        await expect(p.getByRole('alert').filter({ hasText: 'One thing they should improve' })).toBeVisible();
    }
    await p.getByLabel('One thing they should improve').fill(improve);
    if (strongest) await p.getByLabel('The strongest part').fill(strongest);
    if (i === 0) {
        await expect(p.getByText(`${[...improve].length} / 200`)).toBeVisible();
        const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        await shot(p, 's1-phone-form');
    }
    await p.getByRole('button', { name: 'Submit review' }).click();
    await expect(p.getByRole('heading', { name: 'Review submitted' })).toBeVisible();
    await phone.close();
}

test('short-answer questions: template, phone reviews, moderation, published feedback', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto('/#/instructor');
    await page.waitForFunction(() => '__devSignIn' in window);
    await page.evaluate(() => (window as unknown as { __devSignIn: (e: string) => Promise<void> }).__devSignIn('rmaple@neumont.edu'));
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();

    // A template: one rating, an always-answered short answer, an optional one.
    await page.goto('/#/instructor/templates/new');
    await page.getByLabel('Name').fill(templateName);
    const pick = page.getByLabel('Add from the question bank');
    for (const label of ['Clarity and organization', 'One thing they should improve (Short answer)', 'The strongest part (Short answer)']) {
        await pick.selectOption({ label });
        await page.getByRole('button', { name: 'Add', exact: true }).click();
    }
    const improveRow = page.getByRole('listitem', { name: 'One thing they should improve' });
    await expect(improveRow.getByLabel('1 means')).toHaveCount(0); // no scale labels on short answers
    await improveRow.getByLabel('Always answered').check();
    await page.getByRole('button', { name: 'Save template' }).click();
    await expect(page.getByRole('link', { name: templateName })).toBeVisible();

    // Class and session.
    await page.getByRole('link', { name: 'Classes' }).click();
    await page.locator('input[type=file]').first().setInputFiles(join(process.cwd(), 'e2e', 'fixtures', 'roster'));
    await page.getByRole('button', { name: 'Create class' }).click();
    await expect(page.getByRole('heading', { name: /CSC280-SA1/ })).toBeVisible();
    classId = page.url().split('/class/')[1];
    await page.getByRole('link', { name: 'New session' }).first().click();
    await page.getByLabel('Title').fill(`Short answer day ${marker}`);
    await page.getByRole('radio', { name: new RegExp(templateName) }).check();
    await page.getByRole('button', { name: 'Create draft session' }).click();
    await expect(page.locator('.rubric-questions li').filter({ hasText: 'One thing they should improve' })).toContainText('Short answer');
    await page.getByRole('button', { name: 'Open collection' }).click();
    await page.getByRole('link', { name: 'QR code & link' }).click();
    const joinLink = await page.getByLabel('Link').inputValue();

    await phoneReview(browser, joinLink, 'Speak up a little 🎤', 'The live demo', 0);
    await phoneReview(browser, joinLink, 'Cut two slides', '', 1);
    await phoneReview(browser, joinLink, 'HIDE ME please', 'Clear diagrams', 2);

    // The instructor sees every answer; hiding written answers hides the review's short answers too.
    await page.goto(page.url().replace(/\/join$/, '/results'));
    await page.getByRole('button', { name: 'Refresh' }).click();
    await page.getByRole('row', { name: /Cam Diaz/ }).getByRole('link').click();
    await expect(page.getByRole('heading', { name: /Individual reviews \(3/ })).toBeVisible();
    const hideMe = page.locator('.review-item').filter({ hasText: 'HIDE ME please' });
    await expect(hideMe).toContainText('One thing they should improve');
    await hideMe.getByRole('button', { name: 'Hide written answers' }).click();
    await hideMe.getByLabel(/Reason for hiding/).fill('Testing moderation');
    await hideMe.getByRole('button', { name: 'Hide written answers' }).click();
    await expect(hideMe.getByText('Written answers hidden')).toBeVisible();
    await page.getByRole('button', { name: 'Publish' }).click();
    const feedbackLink = await page.locator('.notice--success').getByLabel('Link').inputValue();
    await shot(page, 's2-presenter-results');

    // The presenter sees the visible short answers, and nothing from the hidden review.
    const presenter = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pp = await presenter.newPage();
    await pp.goto(feedbackLink);
    await expect(pp.getByRole('heading', { name: 'Short answers' })).toBeVisible();
    await expect(pp.getByText('Speak up a little 🎤')).toBeVisible();
    await expect(pp.getByText('Cut two slides')).toBeVisible();
    await expect(pp.getByText('The live demo')).toBeVisible();
    await expect(pp.getByText('HIDE ME please')).toHaveCount(0);
    await expect(pp.getByText('Clear diagrams')).toHaveCount(0);
    await shot(pp, 's3-feedback');
    await presenter.close();

    // Clean up through the app (afterAll covers failures).
    await page.goto(`/#/instructor/class/${classId}`);
    await page.getByLabel(/to confirm/).fill('CSC280-SA1 - Software Projects - Section A1');
    await page.getByRole('button', { name: 'Delete class' }).click();
    await expect(page.getByRole('heading', { name: 'Classes' })).toBeVisible();
    classId = null;
    await page.goto('/#/instructor/templates');
    page.on('dialog', (d) => d.accept());
    await page.getByRole('button', { name: `Delete ${templateName}` }).click();
    await expect(page.getByRole('link', { name: templateName })).toHaveCount(0);
    await ctx.close();
});
