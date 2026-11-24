// Lightweight high-performance latency & requests metrics collector
class MetricsCollector {
  private requestCount = 0;
  private errorCount = 0;
  private latencies: number[] = [];

  recordRequest(latencyMs: number, isError: boolean = false) {
    this.requestCount++;
    if (isError) this.errorCount++;
    this.latencies.push(latencyMs);
    if (this.latencies.length > 1000) this.latencies.shift();
  }

  getSnapshot() {
    const avgLatency = this.latencies.length
      ? Math.round(this.latencies.reduce((a, b) => a + b, 0) / this.latencies.length)
      : 0;

    return {
      totalRequests: this.requestCount,
      errorCount: this.errorCount,
      avgLatencyMs: avgLatency,
      p95LatencyMs: this.getPercentile(95),
      timestamp: new Date().toISOString()
    };
  }

  private getPercentile(p: number): number {
    if (!this.latencies.length) return 0;
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const index = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[index] || 0;
  }
}

export const metrics = new MetricsCollector();
