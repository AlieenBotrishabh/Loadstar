import { Suspense, lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { Spinner } from './components/ui/states'

/*
  Routes are code-split. The globe pulls in three.js and its helpers, which is
  by far the heaviest thing here — a visitor who lands on /model to read the
  Cypher should not download a 3D renderer to do it.
*/
const Landing = lazy(() => import('./pages/Landing'))
const NetworkExplorer = lazy(() => import('./pages/NetworkExplorer'))
const RoutePlanner = lazy(() => import('./pages/RoutePlanner'))
const Disruptions = lazy(() => import('./pages/Disruptions'))
const Shipments = lazy(() => import('./pages/Shipments'))
const ShipmentDetail = lazy(() => import('./pages/ShipmentDetail'))
const Insights = lazy(() => import('./pages/Insights'))
const DataModel = lazy(() => import('./pages/DataModel'))
const NotFound = lazy(() => import('./pages/NotFound'))

function RouteFallback() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <Spinner className="size-6 text-beacon" />
    </div>
  )
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          path="/"
          element={
            <Suspense fallback={<RouteFallback />}>
              <Landing />
            </Suspense>
          }
        />
        <Route
          path="/network"
          element={
            <Suspense fallback={<RouteFallback />}>
              <NetworkExplorer />
            </Suspense>
          }
        />
        <Route
          path="/route"
          element={
            <Suspense fallback={<RouteFallback />}>
              <RoutePlanner />
            </Suspense>
          }
        />
        <Route
          path="/disruptions"
          element={
            <Suspense fallback={<RouteFallback />}>
              <Disruptions />
            </Suspense>
          }
        />
        <Route
          path="/shipments"
          element={
            <Suspense fallback={<RouteFallback />}>
              <Shipments />
            </Suspense>
          }
        />
        <Route
          path="/shipments/:ref"
          element={
            <Suspense fallback={<RouteFallback />}>
              <ShipmentDetail />
            </Suspense>
          }
        />
        <Route
          path="/insights"
          element={
            <Suspense fallback={<RouteFallback />}>
              <Insights />
            </Suspense>
          }
        />
        <Route
          path="/model"
          element={
            <Suspense fallback={<RouteFallback />}>
              <DataModel />
            </Suspense>
          }
        />
        <Route
          path="*"
          element={
            <Suspense fallback={<RouteFallback />}>
              <NotFound />
            </Suspense>
          }
        />
      </Route>
    </Routes>
  )
}
