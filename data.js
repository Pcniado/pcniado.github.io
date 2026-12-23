// Write-ups. Newest first. `content` is HTML, rendered on article.html?id=<id>.
const articles = [
    {
        id: "map-shader",
        title: "fixing insomniac games' map shader",
        date: "2026.12",
        tags: ["shaders", "hlsl", "optimisation"],
        readTime: "4 min",
        description: "spider-man 2 ran at 26 fps on my pc with the map open. it was looking for buildings one at a time.",
        content: `
<p>on my pc, spider-man 2 runs at well over 100 fps swinging around the city. then i press the map button and get 26.</p>
<p><a href="assets/writeups/map-shader/map.jpg"><img src="assets/writeups/map-shader/map.jpg" width="1920" height="1025" alt="the pause map: manhattan as a blue hologram" style="width:100%;height:auto"></a></p>
<p>it's a pause screen. nothing is happening on it. dx11 was even worse, 21 fps, so i couldn't just blame dx12 either.</p>
<pre>ryzen 5 3600, rtx 3060 12 gb, 1080p, dlss quality

map open, dx12:  26 fps
map open, dx11:  21 fps</pre>
<h2>what the map even is</h2>
<p>i would've expected a texture, or some low poly model made just for this screen. it's the real city. the game points a camera straight down at manhattan and swaps the building material for a hologram one.</p>
<p><a href="assets/writeups/map-shader/city-close-up.jpg"><img src="assets/writeups/map-shader/city-close-up.jpg" width="960" height="540" alt="close-up of the hologram buildings" style="width:100%;height:auto"></a></p>
<p>not the full detail buildings though. these are impostors, the cheap versions you normally only see far away on the skyline. there are 2,228 of them in that view, and close to 7 million indices.</p>
<p>7 million is a lot, but a 3060 shouldn't drop to 26 fps over it.</p>
<h2>overdraw, obviously</h2>
<p>the hologram is see-through-ish and manhattan is dense, so i figured the gpu was shading a pile of hidden buildings behind the ones you can see. i changed the depth state so it wouldn't.</p>
<p>26 fps. ok, not overdraw.</p>
<p>i didn't have a second theory, so i put in a debug switch that turns off one part of the map every 3 seconds, opened the map and left it running:</p>
<p><a href="assets/writeups/map-shader/frame-time.svg"><img src="assets/writeups/map-shader/frame-time.svg" width="640" height="434" alt="frame time with each part of the map turned off" style="width:100%;height:auto"></a></p>
<p>the second bar is the weird one. i'm not drawing any buildings at all there and the frame still takes 36 ms. the "conversion" at the bottom is the opposite test: everything gets drawn, one compute shader doesn't run, 9.7 ms.</p>
<h2>CS_ImpostorConvertToStd</h2>
<p>impostor vertices are packed into 4 bytes each. the hologram material was written for normal models and wants 16 byte vertices. so the engine runs a compute shader over every building to unpack them into a temporary buffer, and draws from that. there are two passes that draw the buildings (g-buffer and forward), and it does the whole unpack again for each one. that's also why turning off either pass in the chart saves about the same amount.</p>
<p>unpacking a vertex is nothing, a bit of maths and a write. what i didn't expect was the top of the shader:</p>
<pre>// Choose the batch that this thread group belongs to
// (uses scalar ops, all threads in a group work on the same batch)
uint batch_index = 0;
for (; batch_index &lt; IMPOSTOR_CONVERT_MAX - 1; batch_index++)
{
  if (group_id &lt; g_ImpostorConvert.m_Batches[batch_index].m_ThreadGroupEnd)
  {
    break;
  }
}</pre>
<p>one dispatch handles up to 128 buildings, and each thread has to find out which building its vertex is from. it does that by starting at building 0 and walking. if your vertex is in the last one, that's 127 reads from a constant buffer before any actual work starts. per vertex. for the whole city. twice.</p>
<p>i compiled it to see what came out: 1,024 instructions.</p>
<h2>"uses scalar ops"</h2>
<p>i don't think whoever wrote this was being dumb, and the comment is the reason.</p>
<p>a group is 64 threads and all of them are in the same building, so they all walk the same loop and land on the same number. amd gpus have a scalar unit that can do that once for all of them, and the ps5 is amd. walking a list once per 64 vertices is fine.</p>
<p>my 3060 doesn't seem to get that deal. i think it ends up doing the walk in every thread. i can't prove that part: i haven't profiled this on a ps5 or an amd card, i'm going off the comment and my own timings. if you have an amd gpu and the map runs fine for you, i'd like to know.</p>
<h2>the fix</h2>
<p><code>m_ThreadGroupEnd</code> only ever goes up, so the list is already sorted and you can binary search it:</p>
<pre>uint batch_index = 0;
[unroll]
for (uint search_step = IMPOSTOR_CONVERT_MAX / 2; search_step &gt; 0; search_step &gt;&gt;= 1)
{
  uint last = batch_index + search_step - 1;
  if (group_id &gt;= g_ImpostorConvert.m_Batches[last].m_ThreadGroupEnd)
    batch_index += search_step;
}</pre>
<p>7 reads instead of up to 127.</p>
<p>you can't only change the shader though. when there are fewer than 128 buildings in a dispatch, the rest of the array is never written. the old loop didn't care because it always found its building before getting that far. a binary search starts in the middle, so it can read that garbage. filling the unused entries on the cpu side with the biggest possible number sorts it out:</p>
<pre>for (uint32_t i = local_batch_count; i &lt; IMPOSTOR_CONVERT_MAX; i++)
{
  cb_data-&gt;m_Batches[i].m_ThreadGroupEnd = ~0u;
}</pre>
<h2>did it work</h2>
<pre>             before    after
dx12         26 fps    104 fps
dx11         21 fps    111 fps
shader       1024      88 instructions
frame        38 ms     9.6 ms     (dx12)</pre>
<p>yeah. 9.6 ms is the same as i got with the conversion turned off, so there's nothing left to win in that shader. the map looks the same as before.</p>
<p>it still converts the whole city twice a frame when once would do. at this point it's too cheap for me to care.</p>
<p>(code is slightly shortened.)</p>
        `
    },
    {
        id: "WIP",
        title: "something about web security",
        date: "2025.11",
        tags: ["web", "?"],
        readTime: "0 min",
        description: "i feel there will be something here… can't post it yet, still waiting for !!! to contact me back.",
        content: `
            <p>not yet.</p>
        `
    }
];
