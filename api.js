// Pengganti google.script.run: panggilan yang sama, dikirim ke API lewat fetch.
const google = {
  script: {
    get run() {
      let onSuccess = () => {};
      let onFailure = (err) => console.error(err);
      const runner = new Proxy(
        {},
        {
          get(_, name) {
            if (name === 'withSuccessHandler') return (fn) => ((onSuccess = fn), runner);
            if (name === 'withFailureHandler') return (fn) => ((onFailure = fn), runner);
            return (...args) => callApi(name, args).then(onSuccess, onFailure);
          },
        },
      );
      return runner;
    },
  },
};

async function callApi(fn, args) {
  // text/plain supaya browser tidak mengirim preflight CORS, yang tidak didukung Apps Script
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ fn, args }),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error);
  return json.result;
}
