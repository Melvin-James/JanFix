import AppRouter from "./routes/AppRouter";

import AuthInitializer from "./app/AuthInitializer";

import NotificationSocketManager from "./features/notifications/components/NotificationSocketManager";

import { Toaster } from "react-hot-toast";

function App() {

  return (

    <>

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

      <NotificationSocketManager />

      <AppRouter />

    </>
  );
}

export default App;