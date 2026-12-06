// Deletes a class the browser test created, with its sessions and files, straight through the
// emulators' admin REST API ("Bearer owner" bypasses rules in the emulators only). Used when the
// test fails part-way, so it never leaves data in the instructor's local emulators. By id only.
const PROJECT = 'demo-presentation-review';
const ROOT = `http://127.0.0.1:8081/v1/projects/${PROJECT}/databases/(default)/documents`;
const BUCKET = `${PROJECT}.appspot.com`;
const H = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const get = async (path: string) => (await fetch(`${ROOT}/${path}`, { headers: H })).json();
const del = (url: string) => fetch(url, { method: 'DELETE', headers: H });

async function deleteTree(path: string): Promise<void> {
    const ids = await (await fetch(`${ROOT}/${path}:listCollectionIds`, { method: 'POST', headers: H, body: '{}' })).json();
    for (const c of ids.collectionIds ?? []) {
        const list = await get(`${path}/${c}?pageSize=500`);
        for (const d of list.documents ?? []) await deleteTree(d.name.split('/documents/')[1]);
    }
    await del(`${ROOT}/${path}`);
}

async function deleteFiles(prefix: string): Promise<void> {
    const list = await (await fetch(`http://127.0.0.1:9198/v0/b/${BUCKET}/o?prefix=${encodeURIComponent(prefix)}`, { headers: H })).json();
    for (const item of list.items ?? []) await del(`http://127.0.0.1:9198/v0/b/${BUCKET}/o/${encodeURIComponent(item.name)}`);
}

export async function deleteTestClass(classId: string): Promise<void> {
    const sessions = (await get('sessions?pageSize=500')).documents ?? [];
    for (const s of sessions.filter((d: { fields: { classId?: { stringValue?: string } } }) => d.fields.classId?.stringValue === classId)) {
        const sid = s.name.split('/').pop();
        const token = (await get(`sessions/${sid}/private/join`)).fields?.token?.stringValue;
        if (token) await del(`${ROOT}/joinTokens/${token}`);
        for (const p of (await get(`sessions/${sid}/publications`)).documents ?? []) {
            const hash = p.fields.linkHash?.stringValue;
            if (hash) await del(`${ROOT}/feedback/${hash}`);
        }
        await deleteFiles(`sessions/${sid}/`);
        await deleteTree(`sessions/${sid}`);
    }
    await deleteFiles(`classes/${classId}/`);
    await deleteTree(`classes/${classId}`);
}

/** Deletes the browser test's own templates and bank questions, matched by their unique test text. */
export async function deleteTestTemplates(marker: string): Promise<void> {
    for (const [collection, field] of [['templates', 'name'], ['questions', 'label']] as const) {
        const docs = (await get(`${collection}?pageSize=500`)).documents ?? [];
        for (const d of docs) {
            if ((d.fields?.[field]?.stringValue ?? '').includes(marker)) await del(`${ROOT}/${d.name.split('/documents/')[1]}`);
        }
    }
}
