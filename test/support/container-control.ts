import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { getContainerRuntimeClient } from 'testcontainers';

/** Faults for a disposable test container. Testcontainers' own stop() would remove it. */
export async function control(
  container: StartedPostgreSqlContainer,
  action: 'stop' | 'start' | 'pause' | 'unpause',
): Promise<void> {
  const client = await getContainerRuntimeClient();
  const target = client.container.dockerode.getContainer(container.getId());
  if (action === 'stop') await target.stop();
  else if (action === 'start') await target.start();
  else if (action === 'pause') await target.pause();
  else await target.unpause();
}
