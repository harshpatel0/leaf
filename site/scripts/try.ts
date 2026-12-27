/** Leaf by itself. On a small screen it's all of it. */
import { fit, open } from './phone';

const whole = innerWidth <= 600;
const size = () => fit(innerHeight - 124);
addEventListener('resize', size);
size();
void open(whole);
