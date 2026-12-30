/* Same adapter for local and remote sessions. Only opaque input indices cross the API. */
(function () {
  class VolumeAPI {
    static isoDate(value){
      if(!value)return "";
      const iso=value.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
      const d=new Date(iso+"T00:00:00Z");
      if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)||!d.getUTCFullYear()||d.toISOString().slice(0,10)!==iso)
        throw Error("Enter a valid date in YYYY-MM-DD format.");
      return iso;
    }
    constructor(key, dir = "") {
      this.key = key;
      this.dir = dir;
    }
    async request(path, body, signal) {
      const safeRead = ["/stream/meta","/stream/subvolume","/stream/points","/stream/stats","/stream/slice","/stream/catalog","/library/list"].includes(path) || path.startsWith("/input/");
      let res;
      for(let attempt=0;;attempt++){
        try {
          res = await fetch(path, {
        method: "POST",
        headers: { "X-TomoSpace": this.key, "X-Directory": this.dir },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
          if(safeRead && (res.status===502||res.status===503||res.status===504) && attempt<4){
            this.retries=(this.retries||0)+1;
            await new Promise(resolve=>setTimeout(resolve,200*2**attempt));
            signal?.throwIfAborted();
            continue;
          }
          break;
        } catch(error) {
          if(!safeRead || signal?.aborted || !(error instanceof TypeError) || attempt>=4)throw error;
          this.retries=(this.retries||0)+1;
          await new Promise(resolve=>setTimeout(resolve,200*2**attempt));
          signal?.throwIfAborted();
        }
      }
      if (!res.ok)
        throw Error((await res.text()).slice(0, 300) || String(res.status));
      return res;
    }
    range(index, a, b, signal) {
      return this.request(
        "/input/" + index + "/" + a + "/" + b,
        undefined,
        signal,
      );
    }
    full(index, signal) {
      return this.request("/input/" + index, undefined, signal);
    }
    slice(spec, signal) {
      if(spec.localDisplay){
        signal?.throwIfAborted()
        const frame=Motion3D.section(spec)
        if(frame)return Promise.resolve(frame)
      }
      return this.request("/stream/slice", spec, signal);
    }
    async meta(index) {
      return (await this.request("/stream/meta", { index })).json();
    }
  }
  class ReadQueue {
    constructor(limit=4) {
      this.limit = Math.max(1,Math.min(8,limit|0));
      this.wait = [];
      this.active = 0;
      this.cancelled = 0;
    }
    schedule(run, signal, background = false) {
      return new Promise((resolve, reject) => {
        let job = { run, resolve, reject, signal, background };
        job.abort = () => {
          this.cancelled++;
          const index = this.wait.indexOf(job);
          if (index >= 0) this.wait.splice(index,1);
          reject(new DOMException("Cancelled", "AbortError"));
        };
        if(signal.aborted) return job.abort();
        signal.addEventListener("abort", job.abort, {once:true});
        this.wait.push(job);
        this.wait.sort((a, b) => Number(a.background) - Number(b.background));
        this.pump();
      });
    }
    pump() {
      while (this.wait.length && this.active < this.limit) {
        if (this.wait[0].background && this.active) return;
        const j = this.wait.shift();
        this.active++;
        Promise.resolve()
          .then(() => { if(!j.signal.aborted) return j.run(); })
          .then(j.resolve, j.reject)
          .finally(() => {
            j.signal.removeEventListener("abort",j.abort);
            this.active--;
            this.pump();
          });
      }
    }
  }
  window.VolumeAPI = VolumeAPI;
  window.ReadQueue = ReadQueue;
})();


