module.exports = {
  ci: {
    collect: {
      startServerCommand: 'npm --workspace @cafe-erp/web run preview -- --host 127.0.0.1 --port 4173',
      startServerReadyPattern: '4173',
      startServerReadyTimeout: 20000,
      url: ['http://127.0.0.1:4173/login'],
      numberOfRuns: 1,
      settings: {
        formFactor: 'mobile',
        screenEmulation: {
          mobile: true,
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          disabled: false,
        },
        chromeFlags: '--headless=new --no-sandbox --disable-gpu',
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9 }],
        'categories:accessibility': ['error', { minScore: 0.9 }],
        'categories:best-practices': ['error', { minScore: 0.9 }],
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: '.lighthouseci',
    },
  },
};
