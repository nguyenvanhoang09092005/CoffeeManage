export interface AppProps {
  appEnv: string;
}

export function App({ appEnv }: AppProps) {
  return (
    <main>
      <h1>Quản lý Quán Cà Phê</h1>
      <p>Môi trường: {appEnv}</p>
    </main>
  );
}
