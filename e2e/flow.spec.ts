// The whole flow in a real browser: instructor imports a roster and opens a session, three
// reviewers on phone-sized screens submit, the instructor moderates and publishes, the presenter
// reads the link, then the instructor revokes it. Uses the emulators and synthetic names only.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deleteTestClass } from './cleanup';

const SHOTS = process.env.E2E_SCREENSHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page: Page, name: string) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
};

const PHONE = { width: 320, height: 720 };
const title = `Demo day ${Date.now().toString(36)}`;

async function syntheticImageFile(page: Page, name: string, transparent = false) {
    const png = await page.evaluate(async (withTransparency) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 800, height: 500 });
        const g = canvas.getContext('2d')!;
        if (!withTransparency) {
            g.fillStyle = '#2f6fd3';
            g.fillRect(0, 0, 800, 500);
        }
        g.fillStyle = '#ffd166';
        g.beginPath();
        g.arc(400, 250, 180, 0, Math.PI * 2);
        g.fill();
        const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, transparent);
    return { name, mimeType: 'image/png', buffer: Buffer.from(png) };
}

async function signInInstructor(page: Page) {
    await page.goto('/#/instructor');
    await expect(page.getByRole('heading', { name: 'Instructor sign in' })).toBeVisible();
    await page.waitForFunction(() => '__devSignIn' in window);
    await page.evaluate(() => (window as unknown as { __devSignIn: (e: string) => Promise<void> }).__devSignIn('rmaple@neumont.edu'));
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();
}

/** A presenter signs in at #/presenter on their phone and sets their project title and description. */
async function studentEdits(browser: Browser) {
    const ctx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('/#/presenter');
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await page.waitForFunction(() => '__devStudentSignIn' in window);
    await page.evaluate(() =>
        (window as unknown as { __devStudentSignIn: (e: string) => Promise<void> }).__devStudentSignIn('cdiaz@student.neumont.edu')
    );
    const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) });
    await expect(card).toBeVisible();
    await card.getByLabel('Project title (optional)').fill('Maze solver');
    await card.getByLabel('Short description (optional)').fill('A robot that <i>learns</i> mazes.');
    await card.getByLabel('Project link (optional)').fill('github.com/cdiaz/maze-solver');
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card.getByText('Saved.')).toBeVisible();

    // A project image: drawn in the browser (synthetic), uploaded, shown instead of the initials.
    await card.locator('input[type=file]').setInputFiles(await syntheticImageFile(page, 'maze.png'));
    await expect(card.getByText('Image uploaded.')).toBeVisible();
    await expect(card.locator('.avatar--square img')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Use my portal photo' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await shot(page, '02c-student-me');
    await ctx.close();
}

async function review(browser: Browser, joinLink: string, presenter: string, overall: number, i: number) {
    const ctx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(joinLink);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    if (i === 0) await shot(page, '03-join-phone');
    await page.getByRole('button', { name: 'Start review' }).click();
    await expect(page.getByText('Do not review your own presentation.')).toHaveCount(0);
    const logo = page.locator('.review__brand .brand__logo');
    const titleHeading = page.locator('.review__session-title');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const logoBox = await logo.boundingBox();
    const titleBox = await titleHeading.boundingBox();
    expect(logoBox && titleBox && logoBox.y + logoBox.height < titleBox.y).toBe(true);
    const sessionLogo = page.getByRole('img', { name: `Session logo for ${title}` });
    await expect(sessionLogo).toBeVisible();
    await expect(sessionLogo).toHaveAttribute('src', /\.png\?alt=media/);
    await expect(sessionLogo).toHaveCSS('width', '112.5px');
    const sessionLogoBox = await sessionLogo.boundingBox();
    expect(sessionLogoBox && titleBox && sessionLogoBox.y + sessionLogoBox.height < titleBox.y).toBe(true);
    const listOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(listOverflow).toBeLessThanOrEqual(0);

    if (i === 0) {
        // The presenter's own description shows, as plain text.
        await page.getByRole('button', { name: 'Review Cam Diaz — Maze solver' }).click();
        await expect(page.getByText('Project overview', { exact: true })).toHaveCount(0);
        await expect(page.getByText('Project link', { exact: true })).toHaveCount(0);
        await expect(page.getByText('A robot that <i>learns</i> mazes.')).toBeVisible();
        await expect(page.locator('.review__presenter-identity .avatar')).toBeVisible();
        const projectImage = page.locator('.review__project-image');
        await expect(projectImage).toBeVisible();
        const presenterIdentity = page.locator('.review__presenter-identity');
        const projectInfo = page.locator('.review__project-info');
        const avatarBox = await presenterIdentity.locator('.avatar').boundingBox();
        const nameBox = await page.locator('.review__presenter-name').boundingBox();
        const titleBox = await page.locator('.review__presenter-project-title').boundingBox();
        const descriptionBox = await page.locator('.review__presenter-description').boundingBox();
        const projectLinkBox = await page.getByRole('link', { name: /github\.com\/cdiaz\/maze-solver/ }).boundingBox();
        expect(avatarBox && nameBox && nameBox.y >= avatarBox.y + avatarBox.height).toBe(true);
        expect(nameBox && titleBox && titleBox.y >= nameBox.y + nameBox.height).toBe(true);
        expect(descriptionBox && projectLinkBox && projectLinkBox.y >= descriptionBox.y + descriptionBox.height).toBe(true);
        await page.setViewportSize({ width: 1024, height: 720 });
        const desktopIdentityBox = await presenterIdentity.boundingBox();
        const desktopInfoBox = await projectInfo.boundingBox();
        const desktopImageBox = await projectImage.boundingBox();
        expect(
            desktopIdentityBox &&
                desktopInfoBox &&
                desktopImageBox &&
                desktopIdentityBox.x + desktopIdentityBox.width < desktopInfoBox.x &&
                desktopInfoBox.x + desktopInfoBox.width < desktopImageBox.x
        ).toBe(true);
        const desktopGridColumns = await page.locator('.review__presenter-content').evaluate((grid) =>
            getComputedStyle(grid).gridTemplateColumns.split(/\s+/).map((value) => Number.parseFloat(value))
        );
        const projectImageColumnWidth = desktopGridColumns[2];
        if (!desktopImageBox || projectImageColumnWidth === undefined) {
            throw new Error('Expected the project image column to be laid out.');
        }
        expect(desktopImageBox.width).toBeCloseTo(projectImageColumnWidth / 2, 1);
        await expect(presenterIdentity).toHaveCSS('align-self', 'center');
        await page.setViewportSize(PHONE);
        const mobileIdentityBox = await presenterIdentity.boundingBox();
        const mobileInfoBox = await projectInfo.boundingBox();
        const mobileImageBox = await projectImage.boundingBox();
        expect(
            mobileIdentityBox &&
                mobileInfoBox &&
                mobileImageBox &&
                mobileIdentityBox.y + mobileIdentityBox.height < mobileInfoBox.y &&
                mobileInfoBox.y + mobileInfoBox.height < mobileImageBox.y
        ).toBe(true);
        const link = page.getByRole('link', { name: /github\.com\/cdiaz\/maze-solver/ });
        await expect(link).toHaveAttribute('href', 'https://github.com/cdiaz/maze-solver');
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noopener/);
        const submitButton = page.getByRole('button', { name: 'Submit review' });
        const exitButton = page.getByRole('button', { name: 'Exit review' });
        const submitBox = await submitButton.boundingBox();
        const exitBox = await exitButton.boundingBox();
        expect(submitBox && exitBox && exitBox.y > submitBox.y).toBe(true);
        await exitButton.click();
        await page.getByRole('button', { name: `Review ${presenter}` }).click();

        // Empty submit shows the accessible error summary (AC-04, AC-05).
        await page.getByRole('button', { name: 'Submit review' }).click();
        await expect(page.getByRole('alert').filter({ hasText: 'Please fix' })).toBeVisible();
        await shot(page, '04-errors-phone');
    } else {
        await page.getByRole('button', { name: `Review ${presenter}` }).click();
        if (i === 1) await expect(page.locator('.review__presentation-image')).toBeVisible();
    }

    await expect(page.getByText('Do not review your own presentation.')).toHaveCount(0);
    await expect(page.getByText('You are reviewing')).toHaveCount(0);
    for (const legend of ['Clarity and organization', 'Slides and materials', 'Project quality', 'Delivery and engagement', 'Subject understanding']) {
        // Radios by accessible name ("5: Excellent"), which also checks the labels.
        await page.getByRole('group', { name: legend }).getByRole('radio', { name: new RegExp(`^${overall}\\b`) }).check();
    }
    await page.getByRole('group', { name: 'Time management' }).getByRole('radio', { name: 'Not observed' }).check();
    // The Capstone question is always scored: no "Not observed".
    const capstone = page.getByRole('group', { name: 'Meets Capstone expectations' });
    await expect(capstone.getByRole('radio', { name: 'Not observed' })).toHaveCount(0);
    await capstone.getByRole('radio', { name: new RegExp(`^${overall}\\b`) }).check();
    const overallRating = page.getByRole('group', { name: 'Overall rating' });
    await expect(overallRating.getByText('Your overall impression, separate from the scores above.', { exact: true })).toHaveCount(0);
    await expect(overallRating.locator('.stars')).toHaveCSS('justify-content', 'center');
    await expect(overallRating.locator('.stars__glyph').first()).toHaveCSS('font-size', '44.8px');
    await overallRating.getByRole('radio', { name: new RegExp(`^${overall} stars?:`) }).check();
    await page.getByLabel('Please provide any additional comments and feedback to the presenter').fill(
        `Review ${i + 1}: clear structure <b>not bold</b>, slow down a bit.`
    );
    if (i === 0) await shot(page, '05-filled-phone');

    // No horizontal scroll at 320px (AC-20).
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await page.getByRole('button', { name: 'Submit review' }).click();
    await expect(page.getByRole('heading', { name: 'Review submitted' })).toBeVisible();
    if (i === 0) await shot(page, '06-submitted-phone');

    // The presenter is now disabled for this browser.
    await page.getByRole('button', { name: 'Review another presenter' }).click();
    await expect(page.getByRole('button', { name: /Already reviewed on this browser/ })).toHaveCount(1);
    await ctx.close();
}

// If the test fails part-way, remove what it created (normally it deletes its class itself).
let createdClassId: string | null = null;
test.afterAll(async () => {
    if (createdClassId) await deleteTestClass(createdClassId);
});

test('instructor → reviewers → publish → presenter → revoke', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await signInInstructor(page);
    await shot(page, '01-home');

    // Import the synthetic roster (folder picker).
    await page.getByRole('link', { name: 'Classes' }).click();
    await page.locator('input[type=file]').first().setInputFiles(join(process.cwd(), 'e2e', 'fixtures', 'roster'));
    await expect(page.getByText('4 students')).toBeVisible();
    await page.getByRole('button', { name: 'Create class' }).click();
    await expect(page.getByRole('heading', { name: /CSC280-SA1/ })).toBeVisible();
    const classId = page.url().split('/class/')[1];
    const className = 'CSC280-SA1 - Software Projects - Section A1';
    expect(classId).toBeTruthy();
    createdClassId = classId;

    // New session for the class (everyone presents by default).
    await page.getByRole('link', { name: 'New session' }).first().click();
    await page.getByLabel('Title').fill(title);
    await page.getByRole('radio', { name: /^Capstone/ }).check();
    await expect(page.getByRole('heading', { name: /Presenters \(4 of 4\)/ })).toBeVisible();
    await page.getByRole('button', { name: 'Create draft session' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('Some presenters have the same name')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Review questions: Capstone' })).toBeVisible();
    await page.getByLabel('Upload session logo').setInputFiles(await syntheticImageFile(page, 'session.png', true));
    await expect(page.getByText('Session logo uploaded.', { exact: true })).toBeVisible();

    // Give the first Ann Lee a project title so the two are distinguishable.
    const firstAnn = page.getByRole('listitem', { name: 'Ann Lee (1)' });
    await firstAnn.getByLabel('Project title (optional)').fill('Robot arm');
    await firstAnn.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Some presenters have the same name')).toBeHidden();
    await page.getByLabel('Upload presentation image for Ann Lee').first().setInputFiles(await syntheticImageFile(page, 'ann-project.png'));
    await expect(page.getByText('Presentation image uploaded.', { exact: true })).toBeVisible();
    await shot(page, '02-session');

    await page.getByRole('button', { name: 'Open collection' }).click();
    await expect(page.getByText('Open since')).toBeVisible();

    await page.getByRole('link', { name: 'QR code & link' }).click();
    const joinLink = await page.getByLabel('Link').inputValue();
    expect(joinLink).toMatch(/#\/join\/[A-Za-z0-9_-]{43}$/);
    await shot(page, '02b-qr');

    await studentEdits(browser);
    // The instructor sees the student's edit live.
    await page.goBack();
    await expect(page.getByText('Edited by student')).toBeVisible();
    await expect(page.getByRole('button', { name: "Remove Cam Diaz's project image" })).toBeVisible();
    await page.goForward();

    for (const [i, overall] of [5, 4, 3].entries()) await review(browser, joinLink, 'Ann Lee — Robot arm', overall, i);

    // Results.
    await page.goto(page.url().replace(/\/join$/, '/results'));
    await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible();
    await page.getByRole('button', { name: 'Refresh' }).click();
    const row = page.getByRole('row', { name: /Ann Lee — Robot arm/ });
    await expect(row.getByRole('cell').nth(1)).toHaveText('4.0'); // overall mean of 5,4,3
    await shot(page, '07-results');

    // Presenter drill-down: hide one comment, then publish.
    await row.getByRole('link').click();
    await expect(page.getByRole('heading', { name: /Individual reviews \(3/ })).toBeVisible();
    await expect(page.getByText('<b>not bold</b>').first()).toBeVisible(); // markup shown literally
    await page.getByRole('button', { name: 'Hide comment' }).first().click();
    await page.getByLabel(/Reason for hiding/).fill('Testing moderation');
    await page.getByRole('button', { name: 'Hide comment' }).first().click();
    await expect(page.getByText('Comment hidden').first()).toBeVisible();
    await page.getByRole('button', { name: 'Preview what the presenter sees' }).click();
    await expect(page.getByText('Insufficient responses')).toBeVisible(); // timing: all Not observed
    await page.getByRole('button', { name: 'Publish' }).click();
    const feedbackLink = await page.locator('.notice--success').getByLabel('Link').inputValue();
    expect(feedbackLink).toMatch(/#\/feedback\/[A-Za-z0-9_-]{43}$/);
    await shot(page, '08-presenter-results');

    // Presenter reads it without signing in.
    const presenterCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const presenterPage = await presenterCtx.newPage();
    await presenterPage.goto(feedbackLink);
    await expect(presenterPage.getByRole('heading', { name: 'Ann Lee' })).toBeVisible();
    await expect(presenterPage.getByText('Based on 3 reviews')).toBeVisible();
    await expect(presenterPage.locator('.feedback__comments li')).toHaveCount(2); // one hidden
    await shot(presenterPage, '09-feedback');

    // Revoke → the same link shows the generic unavailable page.
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Revoke link' }).click();
    await expect(page.getByText('Link revoked').first()).toBeVisible();
    await presenterPage.reload();
    await expect(presenterPage.getByRole('heading', { name: 'This link is unavailable' })).toBeVisible();

    // Malformed links look the same.
    await presenterPage.goto('/#/feedback/not-a-real-token');
    await expect(presenterPage.getByRole('heading', { name: 'This link is unavailable' })).toBeVisible();

    // Delete the class from the Classes list (by id, never by name: the emulators may hold the
    // instructor's real classes). This also cleans up everything the test created.
    await page.goto('/#/instructor/classes');
    const classRow = page.getByRole('listitem').filter({ has: page.locator(`a[href="#/instructor/class/${classId}"]`) });
    await classRow.getByRole('button', { name: /^Delete / }).click();
    await expect(classRow.getByText(/1 session with 3 reviews/)).toBeVisible();
    const deleteButton = classRow.getByRole('button', { name: 'Delete class' });
    await expect(deleteButton).toBeDisabled();
    await classRow.getByLabel(/to confirm/).fill(className);
    await shot(page, '10-delete-class');
    await deleteButton.click();
    await expect(page.locator(`a[href="#/instructor/class/${classId}"]`)).toHaveCount(0);
    createdClassId = null;
    // Its links died with it.
    await presenterPage.goto(joinLink);
    await expect(presenterPage.getByRole('heading', { name: 'This invitation is no longer valid' })).toBeVisible();

    await presenterCtx.close();
    await ctx.close();
});
