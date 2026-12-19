import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AbhyasProvider } from './context/AbhyasContext';
import { ThemeProvider } from './context/ThemeContext';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { AttemptTest } from './pages/AttemptTest';
import { UploadPdf } from './pages/UploadPdf';
import { CreateTest } from './pages/CreateTest';
import { Instructions } from './pages/Instructions';
import { ExamScreen } from './pages/ExamScreen';
import { Results } from './pages/Results';
import { History } from './pages/History';

export default function App() {
  return (
    <ThemeProvider>
      <AbhyasProvider>
        <BrowserRouter>
          <Routes>
            {/* Isolated full-viewport NTA-style exam interface (always authentic light CBT theme) */}
            <Route path="/exam/:attemptId" element={<ExamScreen />} />

            {/* Calm, eye-friendly Abhyas workspace */}
            <Route
              path="/"
              element={
                <Layout>
                  <Dashboard />
                </Layout>
              }
            />
            <Route
              path="/attempt-test"
              element={
                <Layout>
                  <AttemptTest />
                </Layout>
              }
            />
            <Route
              path="/upload"
              element={
                <Layout>
                  <UploadPdf />
                </Layout>
              }
            />
            <Route
              path="/create"
              element={
                <Layout>
                  <CreateTest />
                </Layout>
              }
            />
            <Route
              path="/exam/:testId/instructions"
              element={
                <Layout>
                  <Instructions />
                </Layout>
              }
            />
            <Route
              path="/results/:attemptId"
              element={
                <Layout>
                  <Results />
                </Layout>
              }
            />
            <Route
              path="/history"
              element={
                <Layout>
                  <History />
                </Layout>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AbhyasProvider>
    </ThemeProvider>
  );
}
