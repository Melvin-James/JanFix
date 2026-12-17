import AppRouter from "./routes/AppRouter";

import AuthInitializer from "./app/AuthInitializer";

import GoogleMapsProvider from "./app/GoogleMapsProvider";

import { Toaster } from "react-hot-toast";

function App() {

  return (

    <GoogleMapsProvider>

      <Toaster
        position="top-center"
        reverseOrder={false}
        toastOptions={{
          duration: 3000,
          style: {
            fontSize: "14px",
            color: "#333",
          },
        }}
      />

      <AuthInitializer />

      <AppRouter />

    </GoogleMapsProvider>
  );
}

export default App;