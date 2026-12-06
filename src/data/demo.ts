import { usingEmulator } from '../firebase';
import { createClass, createSession, saveStudents, setSessionState } from './store';

const STUDENTS = [
    { id: 'demo-avery', firstName: 'Avery', lastName: 'Stone', projectTitle: 'Garden Planner' },
    { id: 'demo-blair', firstName: 'Blair', lastName: 'Chen', projectTitle: 'Campus Navigator' },
    { id: 'demo-casey', firstName: 'Casey', lastName: 'Morgan', projectTitle: 'Study Buddy' },
    { id: 'demo-devon', firstName: 'Devon', lastName: 'Patel', projectTitle: 'Recycling Sorter' },
] as const;

/** Creates fictional sample students and an open review session in the local emulator only. */
export async function createDemoSession(ownerUid: string): Promise<string> {
    if (!import.meta.env.DEV || !usingEmulator) {
        throw new Error('Sample data can only be created in the local development emulator.');
    }

    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const classId = await createClass(ownerUid, `Fictional sample class ${stamp}`);
    await saveStudents(
        classId,
        STUDENTS.map(({ id, firstName, lastName }) => ({ id, firstName, lastName }))
    );

    const sessionId = await createSession(
        ownerUid,
        classId,
        {
            title: `Sample presentations ${stamp}`,
            description: 'A practice session with fictional student and project names.',
        },
        STUDENTS.map(({ id, firstName, lastName, projectTitle }) => ({
            studentId: id,
            displayName: `${firstName} ${lastName}`,
            projectTitle,
            photoUrl: null,
        }))
    );
    await setSessionState(sessionId, 'open');
    return sessionId;
}
