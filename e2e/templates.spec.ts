// The instructor's own review templates and question bank, in a real browser (emulators, synthetic text).
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deleteTestTemplates } from './cleanup';

const SHOTS = process.env.E2E_SCREENSHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page: Page, name: string) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
};

// Unique per run, so cleanup only ever touches what this test made.
const marker = `e2e${Date.now().toString(36)}`;
const name = `Capstone final ${marker}`;
const question = `Used version control well ${marker}`;
const copied = `Technical depth ${marker}`;

test.afterAll(() => deleteTestTemplates(marker));

test('copy a built-in template, add a new question, use it for a session, delete it', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto('/#/instructor');
    await page.waitForFunction(() => '__devSignIn' in window);
    await page.evaluate(() => (window as unknown as { __devSignIn: (e: string) => Promise<void> }).__devSignIn('rmaple@neumont.edu'));
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();

    await page.getByRole('link', { name: 'Questions' }).click();
    await expect(page.getByRole('heading', { name: 'Review questions' })).toBeVisible();

    // Edit a copy of a built-in question, with its own meaning of 1 and 5.
    await page.getByText(/^Built-in questions/).click();
    await page.getByRole('button', { name: 'Edit a copy of Technical depth' }).click();
    const copyForm = page.getByRole('group', { name: 'Question details' });
    await copyForm.getByLabel('Question', { exact: true }).fill(copied);
    await copyForm.getByLabel('1 means').fill('Hard to follow');
    await copyForm.getByLabel('5 means').fill('Crystal clear');
    await copyForm.getByRole('button', { name: 'Save my copy' }).click();
    await expect(page.getByText(`Replaced by your copy “${copied}”`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit a copy of Technical depth' })).toHaveCount(0);
    const capstoneRow = page.getByRole('listitem').filter({ hasText: 'Capstone' }).filter({ hasText: 'Copy' }).first();
    await capstoneRow.getByRole('link', { name: 'Copy' }).click();

    await expect(page.getByRole('heading', { name: 'New template' })).toBeVisible();
    await expect(page.getByLabel('Name')).toHaveValue('Capstone (copy)');
    await page.getByLabel('Name').fill(name);
    await expect(page.getByRole('heading', { name: /Questions \(7 of at most 12\)/ })).toBeVisible();

    // Remove one, reorder, write a new always-scored question (saved to the bank), add one from the bank.
    await page.getByRole('button', { name: 'Remove Time management' }).click();
    await page.getByRole('button', { name: 'Move Meets Capstone expectations up' }).click();
    await page.getByRole('button', { name: 'Write a new question' }).click();
    const form = page.getByRole('group', { name: 'Question details' });
    await form.getByLabel('Question', { exact: true }).fill(question);
    await form.getByLabel('Description (optional)').fill('Small, clear commits with useful messages');
    await form.getByLabel(/Always scored/).check();
    await form.getByLabel('1 means').fill('Never');
    await form.getByLabel('5 means').fill('Always');
    await form.getByRole('button', { name: 'Add question' }).click();
    await page.getByLabel('Add from the question bank').selectOption({ label: 'Demo' });
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    // The edited copy replaces the built-in question in the picker.
    const picker = page.getByLabel('Add from the question bank');
    await expect(picker.locator('option', { hasText: /^Technical depth$/ })).toHaveCount(0);
    await picker.selectOption({ label: copied });
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    // A yes/no question from the built-in bank: it doesn't count toward "must score".
    await page.getByLabel('Add from the question bank').selectOption({ label: 'Was a working build shown? (Yes / No)' });
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Questions \(10 of at most 12\)/ })).toBeVisible();
    await expect(page.getByText('Of the 9 1–5 rating questions')).toBeVisible();
    // Two always-scored questions now: the minimum can't go below 2.
    await page.getByLabel('Rating questions a reviewer must score').fill('6');
    await shot(page, 't1-editor');
    await page.getByRole('button', { name: 'Save template' }).click();

    // Listed, and the new question is in the bank.
    await expect(page.getByRole('heading', { name: 'Review questions' })).toBeVisible();
    await expect(page.getByRole('link', { name })).toBeVisible();
    await expect(page.getByText('10 questions, at least 6 scored')).toBeVisible();
    await expect(page.getByText(question)).toBeVisible();
    await shot(page, 't2-list');

    // Offered when creating a session, with its questions in order.
    await page.goto('/#/instructor/new');
    await page.getByRole('radio', { name: new RegExp(name) }).check();
    await page.getByText(`Questions in “${name}”`).click();
    const items = page.locator('.rubric-questions li');
    await expect(items.nth(4)).toContainText('Meets Capstone expectations');
    await expect(items.nth(5)).toContainText('Subject understanding');
    await expect(items.nth(6)).toContainText(question);
    await expect(items.nth(6)).toContainText('Always scored');
    await expect(items.nth(6)).toContainText('1 = Never · 5 = Always');
    await expect(items.nth(7)).toContainText('Demo');
    await expect(items.nth(8)).toContainText(copied);
    await expect(items.nth(8)).toContainText('1 = Hard to follow · 5 = Crystal clear');
    await expect(items.nth(9)).toContainText('Was a working build shown?');
    await expect(items.nth(9)).toContainText('Yes / No');
    await expect(page.getByText('Reviewers score at least 6 of 9 rating questions, answer the yes/no questions,')).toBeVisible();

    // Phone width: the editor has no horizontal scroll.
    await page.goto('/#/instructor/templates');
    await page.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name: 'Edit template' })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await shot(page, 't3-editor-phone');
    await page.setViewportSize({ width: 1280, height: 900 });

    // Delete the template and the bank question.
    await page.goto('/#/instructor/templates');
    page.on('dialog', (d) => d.accept());
    await page.getByRole('button', { name: `Delete ${name}` }).click();
    await expect(page.getByRole('link', { name })).toHaveCount(0);
    await page.getByRole('button', { name: `Delete ${question}` }).click();
    await expect(page.getByText(question)).toHaveCount(0);
    // Deleting the copy brings the built-in question back.
    await page.getByRole('button', { name: `Delete ${copied}` }).click();
    await page.getByText(/^Built-in questions/).click();
    await expect(page.getByRole('button', { name: 'Edit a copy of Technical depth' })).toBeVisible();
    await ctx.close();
});
