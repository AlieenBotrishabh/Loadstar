import { Link } from 'react-router-dom'
import { Button } from '../components/ui/primitives'

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-5 text-center">
      <p className="font-mono text-sm text-beacon">404</p>
      <h1 className="mt-4 text-3xl font-semibold">No route to this page</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        There is no path from here to whatever you were looking for. The network, on the other
        hand, has quite a few.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/">
          <Button>Back to the globe</Button>
        </Link>
        <Link to="/route">
          <Button variant="outline">Plan a route</Button>
        </Link>
      </div>
    </div>
  )
}
