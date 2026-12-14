'use client';

import { useRef } from 'react';
import TestimonialCard from './TestimonialCard';
import useInView from '../../hooks/useInView';
import TESTIMONIALS, { type Testimonial } from '../../data/testimonials';
import styles from './Testimonials.module.scss';
import reveal from '../../styles/reveal.module.scss';

export interface TestimonialsProps {
  items?: Testimonial[];
}

export default function Testimonials({ items }: TestimonialsProps) {
  const cardsRef = useRef<HTMLDivElement>(null);
  const visible = useInView(cardsRef);
  const sectionRef = useRef<HTMLElement>(null);
  const sectionVisible = useInView(sectionRef, 0.1);

  const list = items && items.length > 0 ? items : TESTIMONIALS;
  const marqueeTestimonials = [...list, ...list];

  return (
    <section
      className={`${styles.testimonials} ${reveal.sectionReveal} ${
        sectionVisible ? reveal.sectionVisible : ''
      }`}
      ref={sectionRef}
    >
      <div className={styles.inner}>
        <h2 className={styles.heading}>
          Real <span className={styles.highlight}>Homes.</span> Real{' '}
          <span className={styles.highlight}>Bills.</span> Real{' '}
          <span className={styles.highlight}>Savings.</span>
        </h2>
      </div>

      <div
        className={`${styles.marquee} ${visible ? styles.cardVisible : styles.cardReveal}`}
        ref={cardsRef}
      >
        <div className={styles.marqueeTrack}>
          {marqueeTestimonials.map((testimonial, index) => (
            <div className={styles.marqueeCard} key={index}>
              <TestimonialCard {...testimonial} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
