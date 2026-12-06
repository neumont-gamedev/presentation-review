import { lazy, Suspense, useEffect, useState } from 'react';
import { Loading } from './components/Loading';
import { FeedbackPage } from './pages/FeedbackPage';
import { Home } from './pages/Home';
import { JoinPage } from './pages/JoinPage';
import { ReviewPage } from './pages/ReviewPage';

// Only instructors need the console (and the Storage SDK it pulls in), so phones skip it.
// Students editing their own presenter info: lazy too, so reviewers' phones skip its sign-in code.
const StudentPage = lazy(() => import('./pages/student/StudentPage').then((m) => ({ default: m.StudentPage })));
const InstructorApp = lazy(() => import('./pages/instructor/InstructorApp').then((m) => ({ default: m.InstructorApp })));

// Hash routing (as in Herd): tokens live in the URL fragment, which is never sent to the server.
function currentPath(): string[] {
    return (window.location.hash.replace(/^#\/?/, '') || '')
        .split('/')
        .filter(Boolean)
        .map((part) => {
            try {
                return decodeURIComponent(part);
            } catch {
                return part;
            }
        });
}

export function navigate(path: string, { replace = false } = {}) {
    if (replace) window.location.replace(`#${path}`);
    else window.location.hash = path;
}

export function App() {
    const [path, setPath] = useState(currentPath);

    useEffect(() => {
        const onChange = () => {
            setPath(currentPath());
            window.scrollTo(0, 0);
        };
        window.addEventListener('hashchange', onChange);
        return () => window.removeEventListener('hashchange', onChange);
    }, []);

    const [page, ...params] = path;
    switch (page) {
        case 'join':
            return <JoinPage token={params[0]} />;
        case 'review':
            return <ReviewPage sessionId={params[0]} />;
        case 'feedback':
            return <FeedbackPage token={params[0]} />;
        case 'presenter':
        case 'me':
            return (
                <Suspense fallback={<Loading />}>
                    <StudentPage />
                </Suspense>
            );
        case 'instructor':
            return (
                <Suspense fallback={<Loading />}>
                    <InstructorApp params={params} />
                </Suspense>
            );
        default:
            return <Home />;
    }
}
