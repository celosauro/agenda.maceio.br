import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { HomePage, EventDetailsPage } from './pages';
import { PaletteSwitcher } from './components';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/evento/:slug" element={<EventDetailsPage />} />
      </Routes>
      <PaletteSwitcher />
    </BrowserRouter>
  );
}

export default App;
